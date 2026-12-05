import { BrowserWindow, dialog, ipcMain, nativeTheme, shell, type IpcMainInvokeEvent } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { basename, isAbsolute, relative } from 'node:path'
import { realpath } from 'node:fs/promises'
import { IPC, type ProjectInfo, type Result } from '../shared/types'
import * as mise from './miseService'
import * as store from './configStore'
import { statfs } from 'node:fs/promises'
import { cancelScan, defaultScanners, runClean, runScan } from './cleaner/engine'
import * as extras from './miseExtras'
import { discoverProjects, scanProject } from './projectScan'
import { applyIdeSettings, ideSettings } from './ideSetup'
import { listDir, moveToTrash, sizeOf } from './diskExplorer'
import { updateTray } from './tray'
import { HOME } from './platform'
import { externalInstalls, linkIntoMise, removeBrokenLink } from './legacy/external'
import { supportCycles, versionDetails } from './versionInfo'
import { checkForUpdate, installUpdate } from './updater'

const TOOL_RE = /^[A-Za-z0-9][A-Za-z0-9@._:/+-]*$/
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

function assertTool(tool: string): void {
  if (typeof tool !== 'string' || !TOOL_RE.test(tool)) throw new Error(`Invalid tool name: ${tool}`)
}
function assertVersion(version: string): void {
  if (typeof version !== 'string' || !VERSION_RE.test(version)) throw new Error(`Invalid version: ${version}`)
}
async function assertProject(path: string): Promise<void> {
  if (!(await store.getProjects()).includes(path)) throw new Error('Project is not tracked.')
}

async function wrap<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

type Handler = (e: IpcMainInvokeEvent, ...args: never[]) => unknown
const handle = (channel: string, fn: Handler): void => ipcMain.handle(channel, fn as never)

export function registerIpc(): void {
  handle(IPC.miseStatus, () => mise.getStatus())

  // ----- MeezKit updates -----
  handle(IPC.updateCheck, () => wrap(() => checkForUpdate()))
  handle(IPC.updateInstall, (e) =>
    wrap(async () => {
      await installUpdate(e.sender)
      return true as const
    })
  )

  // ----- onboarding / environment setup -----
  handle(IPC.checkSetup, () => mise.checkSetup())
  handle(IPC.installMise, (e) => wrap(() => mise.installMise(e.sender)))
  handle(IPC.configureShell, () => wrap(() => mise.configureShell()))

  // ----- tracked tools -----
  handle(IPC.trackedTools, () => wrap(async () => store.getTrackedTools(await mise.detectedTools())))
  handle(IPC.addTool, (_e, tool: string) =>
    wrap(async () => {
      assertTool(tool)
      return store.addTrackedTool(tool)
    })
  )
  handle(IPC.removeTool, (_e, tool: string) => wrap(() => store.removeTrackedTool(tool)))
  handle(IPC.registry, () => wrap(() => mise.getRegistry()))

  // ----- versions -----
  handle(IPC.installed, (_e, tool: string) =>
    wrap(async () => {
      assertTool(tool)
      return mise.listInstalled(tool)
    })
  )
  handle(IPC.allInstalled, () => wrap(() => mise.listAllInstalled()))
  handle(IPC.remote, (_e, tool: string) =>
    wrap(async () => {
      assertTool(tool)
      const [remote, cycles] = await Promise.all([mise.listRemote(tool), supportCycles(tool)])
      return { ...remote, cycles }
    })
  )
  handle(IPC.versionDetails, (_e, tool: string, version: string, releasedAt?: string) =>
    wrap(async () => {
      assertTool(tool)
      assertVersion(version)
      return versionDetails(tool, version, typeof releasedAt === 'string' ? releasedAt : undefined)
    })
  )

  const versionJob =
    (verb: string, argsFor: (spec: string) => string[]) =>
    (e: IpcMainInvokeEvent, tool: string, version: string) =>
      wrap(async () => {
        assertTool(tool)
        assertVersion(version)
        const spec = `${tool}@${version}`
        return mise.streamMise(e.sender, argsFor(spec), { label: `${verb} ${spec}` })
      })

  handle(IPC.install, versionJob('Install', (s) => ['install', '--verbose', s]))
  handle(IPC.uninstall, versionJob('Uninstall', (s) => ['uninstall', s]))
  handle(IPC.setGlobal, versionJob('Set global', (s) => ['use', '--global', s]))
  handle(IPC.cancelJob, (_e, jobId: string) => mise.cancelJob(jobId))

  // ----- projects -----
  handle(IPC.projectsList, () => wrap(() => store.getProjects()))
  handle(IPC.projectsAdd, (e) =>
    wrap(async () => {
      const win = BrowserWindow.fromWebContents(e.sender)
      const opts = { title: 'Add Project Folder', properties: ['openDirectory', 'createDirectory'] as const }
      const res = win
        ? await dialog.showOpenDialog(win, { ...opts, properties: [...opts.properties] })
        : await dialog.showOpenDialog({ ...opts, properties: [...opts.properties] })
      if (res.canceled || !res.filePaths[0]) return store.getProjects()
      return store.addProject(res.filePaths[0])
    })
  )
  handle(IPC.projectsRemove, (_e, path: string) => wrap(() => store.removeProject(path)))
  handle(IPC.projectInspect, async (_e, path: string): Promise<ProjectInfo> => {
    const name = basename(path)
    const exists = existsSync(path) && statSync(path).isDirectory()
    if (!exists) return { path, name, exists, tools: [], error: 'Folder no longer exists.' }
    return { name, exists, ...(await mise.inspectProject(path)) }
  })
  handle(IPC.projectUse, (e, path: string, tool: string, version: string, dir?: unknown) =>
    wrap(async () => {
      await assertProject(path)
      assertTool(tool)
      assertVersion(version)
      // A subfolder (e.g. one app in a monorepo) must really be inside the project, symlinks resolved.
      let cwd = path
      if (dir !== undefined && dir !== path) {
        if (typeof dir !== 'string' || !isAbsolute(dir)) throw new Error('Invalid folder.')
        const [realDir, realRoot] = await Promise.all([realpath(dir), realpath(path)])
        if (!mise.isInside(realDir, realRoot)) throw new Error('That folder is not inside the project.')
        cwd = realDir
      }
      const where = cwd === path ? basename(path) : relative(path, cwd) || basename(path)
      // --pin writes the exact release (e.g. 20.19.5 for node@20), so everyone on the project gets the same one.
      return mise.streamMise(e.sender, ['use', '--pin', `${tool}@${version}`], {
        cwd,
        label: `Pin ${tool}@${version} in ${where}`
      })
    })
  )
  handle(IPC.projectDetect, (_e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return scanProject(path)
    })
  )
  handle(IPC.projectIde, (_e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return ideSettings(path)
    })
  )
  handle(IPC.projectIdeApply, (_e, path: string, keys: unknown) =>
    wrap(async () => {
      await assertProject(path)
      if (!Array.isArray(keys) || !keys.every((k) => typeof k === 'string')) throw new Error('Invalid settings.')
      return applyIdeSettings(path, keys)
    })
  )
  // Only folders from the latest discovery can be added in bulk.
  let discovered = new Set<string>()
  handle(IPC.projectsDiscover, () =>
    wrap(async () => {
      const found = await discoverProjects(await store.getProjects())
      discovered = new Set(found.map((p) => p.path))
      return found
    })
  )
  handle(IPC.projectsAddMany, (_e, paths: unknown) =>
    wrap(async () => {
      if (!Array.isArray(paths)) throw new Error('Invalid folders.')
      let list = await store.getProjects()
      for (const p of paths) if (typeof p === 'string' && discovered.has(p)) list = await store.addProject(p)
      return list
    })
  )
  handle(IPC.projectUnuse, (e, path: string, tool: string, configPath: string) =>
    wrap(async () => {
      await assertProject(path)
      assertTool(tool)
      if (!configPath || configPath === path || !mise.isInside(configPath, path)) {
        throw new Error('This tool is not pinned by a config file inside the project.')
      }
      return mise.streamMise(e.sender, ['unuse', '--no-prune', '--path', configPath, tool], {
        cwd: path,
        label: `Unpin ${tool} from ${basename(path)}`
      })
    })
  )
  handle(IPC.projectInstall, (e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return mise.streamMise(e.sender, ['install'], { cwd: path, label: `Install missing tools in ${basename(path)}` })
    })
  )
  handle(IPC.projectTrust, (e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return mise.streamMise(e.sender, ['trust', path], { cwd: path, label: `Trust ${basename(path)}` })
    })
  )

  handle(IPC.revealPath, (_e, path: string) => {
    if (typeof path === 'string' && isAbsolute(path)) shell.showItemInFolder(path)
  })

  // ----- Dev Cleaner -----
  const emit = (sender: Electron.WebContents, channel: string, e: unknown): void => {
    if (!sender.isDestroyed()) sender.send(channel, e)
  }
  handle(IPC.cleanerScan, (e) =>
    wrap(async () => {
      const [rules, projects, settings] = await Promise.all([store.getIgnoreRules(), store.getProjects(), store.getCleanerSettings()])
      let cancelled = false
      const items = await runScan(
        (ev) => {
          if (ev.type === 'done') cancelled = ev.cancelled
          emit(e.sender, IPC.scanEvent, ev)
        },
        rules,
        defaultScanners(projects, settings)
      )
      if (!cancelled) {
        await store.setLastScan(items.filter((i) => i.recommended).reduce((s, i) => s + i.sizeBytes, 0))
        void updateTray()
      }
      return items
    })
  )
  handle(IPC.cleanerCancel, () => cancelScan())
  handle(IPC.cleanerClean, (e, ids: unknown) =>
    wrap(async () => {
      const [rules, settings] = await Promise.all([store.getIgnoreRules(), store.getCleanerSettings()])
      const summary = await runClean(ids, e.sender, (ev) => emit(e.sender, IPC.cleanEvent, ev), rules, settings.useTrash)
      if (summary.cleaned.length) {
        await store.addHistory({ at: new Date().toISOString(), freedBytes: summary.freedBytes, items: summary.cleaned.length })
      }
      return summary
    })
  )
  handle(IPC.cleanerSettingsGet, () => wrap(() => store.getCleanerSettings()))
  handle(IPC.cleanerSettingsSet, (_e, settings: unknown) => wrap(() => store.setCleanerSettings(settings)))
  handle(IPC.cleanerHistory, () => wrap(() => store.getHistory()))
  handle(IPC.diskSpace, () =>
    wrap(async () => {
      const s = await statfs(HOME)
      return { freeBytes: s.bavail * s.bsize, totalBytes: s.blocks * s.bsize }
    })
  )
  handle(IPC.appearanceGet, () => wrap(() => store.getAppearance()))
  handle(IPC.appearanceSet, (_e, mode: unknown) =>
    wrap(async () => {
      const saved = await store.setAppearance(mode)
      nativeTheme.themeSource = saved
      return saved
    })
  )
  handle(IPC.diskList, (_e, path: string) => wrap(() => listDir(path)))
  handle(IPC.diskSize, (_e, path: string) => wrap(() => sizeOf(path)))
  handle(IPC.diskTrash, (_e, path: string) =>
    wrap(async () => {
      await moveToTrash(path)
      return true as const
    })
  )
  handle(IPC.pickFolder, (e, title: unknown) =>
    wrap(async () => {
      const win = BrowserWindow.fromWebContents(e.sender)
      const opts = { title: typeof title === 'string' ? title.slice(0, 100) : 'Choose a folder', properties: ['openDirectory' as const] }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      return res.canceled ? null : (res.filePaths[0] ?? null)
    })
  )
  handle(IPC.ignoreGet, () => wrap(() => store.getIgnoreRules()))
  handle(IPC.ignoreSet, (_e, rules: unknown) => wrap(() => store.setIgnoreRules(rules)))
  handle(IPC.ignorePickFolder, (e) =>
    wrap(async () => {
      const win = BrowserWindow.fromWebContents(e.sender)
      const opts = { title: 'Never scan or clean this folder', properties: ['openDirectory' as const] }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      return res.canceled ? null : (res.filePaths[0] ?? null)
    })
  )

  // ----- mise extras: updates, doctor, project tasks and env -----
  handle(IPC.miseOutdated, (_e, bump: unknown) => wrap(() => extras.outdated(bump === true)))
  handle(IPC.miseUpgrade, (e, tool: unknown, bump: unknown) =>
    wrap(async () => {
      if (tool !== null) assertTool(tool as string)
      return extras.upgrade(e.sender, tool as string | null, bump === true)
    })
  )
  handle(IPC.miseDoctor, () => wrap(() => extras.doctor()))
  handle(IPC.projectTasks, (_e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return extras.tasks(path)
    })
  )
  handle(IPC.projectRunTask, (e, path: string, task: unknown) =>
    wrap(async () => {
      await assertProject(path)
      if (typeof task !== 'string') throw new Error('Invalid task name.')
      return extras.runTask(e.sender, path, task)
    })
  )
  handle(IPC.projectEnv, (_e, path: string) =>
    wrap(async () => {
      await assertProject(path)
      return extras.env(path)
    })
  )
  handle(IPC.projectEnvSet, (_e, path: string, key: unknown, value: unknown) =>
    wrap(async () => {
      await assertProject(path)
      if (typeof key !== 'string' || typeof value !== 'string') throw new Error('Invalid variable.')
      return extras.envSet(path, key, value)
    })
  )
  handle(IPC.projectEnvUnset, (_e, path: string, key: unknown) =>
    wrap(async () => {
      await assertProject(path)
      if (typeof key !== 'string') throw new Error('Invalid variable.')
      return extras.envUnset(path, key)
    })
  )

  // ----- installs found outside mise -----
  handle(IPC.external, (_e, tool: string) =>
    wrap(async () => {
      assertTool(tool)
      return externalInstalls(tool)
    })
  )
  handle(IPC.link, (e, id: string) => wrap(() => linkIntoMise(String(id), e.sender)))
  handle(IPC.removeBrokenLink, (_e, tool: string, version: string) =>
    wrap(async () => {
      assertTool(tool)
      assertVersion(version)
      await removeBrokenLink(tool, version)
      return true as const
    })
  )

}
