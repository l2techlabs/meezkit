import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type CleanEvent, type JobEvent, type MeezKitApi, type Platform, type ScanEvent, type UpdateEvent } from '../shared/types'

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args)

const HOME_ARG = '--meezkit-home='
const homeDir = process.argv.find((a) => a.startsWith(HOME_ARG))?.slice(HOME_ARG.length) ?? ''
const VERSION_ARG = '--meezkit-version='
const appVersion = process.argv.find((a) => a.startsWith(VERSION_ARG))?.slice(VERSION_ARG.length) ?? ''
const PLATFORM_ARG = '--meezkit-platform='
const platform = (process.argv.find((a) => a.startsWith(PLATFORM_ARG))?.slice(PLATFORM_ARG.length) ?? 'darwin') as Platform

const api: MeezKitApi = {
  homeDir,
  appVersion,
  platform,
  checkForUpdate: () => invoke(IPC.updateCheck),
  installUpdate: () => invoke(IPC.updateInstall),
  onUpdateEvent: (cb) => {
    const listener = (_e: IpcRendererEvent, evt: UpdateEvent): void => cb(evt)
    ipcRenderer.on(IPC.updateEvent, listener)
    return () => ipcRenderer.removeListener(IPC.updateEvent, listener)
  },
  miseStatus: () => invoke(IPC.miseStatus),
  checkSetup: () => invoke(IPC.checkSetup),
  installMise: () => invoke(IPC.installMise),
  configureShell: () => invoke(IPC.configureShell),
  trackedTools: () => invoke(IPC.trackedTools),
  addTool: (tool) => invoke(IPC.addTool, tool),
  removeTool: (tool) => invoke(IPC.removeTool, tool),
  registry: () => invoke(IPC.registry),
  installed: (tool) => invoke(IPC.installed, tool),
  allInstalled: () => invoke(IPC.allInstalled),
  remote: (tool) => invoke(IPC.remote, tool),
  install: (tool, version) => invoke(IPC.install, tool, version),
  uninstall: (tool, version) => invoke(IPC.uninstall, tool, version),
  setGlobal: (tool, version) => invoke(IPC.setGlobal, tool, version),
  cancelJob: (jobId) => invoke(IPC.cancelJob, jobId),
  onJobEvent: (cb) => {
    const listener = (_e: IpcRendererEvent, evt: JobEvent): void => cb(evt)
    ipcRenderer.on(IPC.jobEvent, listener)
    return () => ipcRenderer.removeListener(IPC.jobEvent, listener)
  },
  projectsList: () => invoke(IPC.projectsList),
  projectsAdd: () => invoke(IPC.projectsAdd),
  projectsRemove: (path) => invoke(IPC.projectsRemove, path),
  projectInspect: (path) => invoke(IPC.projectInspect, path),
  projectUse: (path, tool, version, dir) => invoke(IPC.projectUse, path, tool, version, dir),
  projectDetect: (path) => invoke(IPC.projectDetect, path),
  projectIde: (path) => invoke(IPC.projectIde, path),
  projectIdeApply: (path, keys) => invoke(IPC.projectIdeApply, path, keys),
  projectsDiscover: () => invoke(IPC.projectsDiscover),
  projectsAddMany: (paths) => invoke(IPC.projectsAddMany, paths),
  projectUnuse: (path, tool, configPath) => invoke(IPC.projectUnuse, path, tool, configPath),
  projectTrust: (path) => invoke(IPC.projectTrust, path),
  projectInstall: (path) => invoke(IPC.projectInstall, path),
  revealPath: (path) => invoke(IPC.revealPath, path),
  cleanerScan: () => invoke(IPC.cleanerScan),
  cleanerCancel: () => invoke(IPC.cleanerCancel),
  cleanerClean: (ids) => invoke(IPC.cleanerClean, ids),
  onScanEvent: (cb) => {
    const listener = (_e: IpcRendererEvent, evt: ScanEvent): void => cb(evt)
    ipcRenderer.on(IPC.scanEvent, listener)
    return () => ipcRenderer.removeListener(IPC.scanEvent, listener)
  },
  onCleanEvent: (cb) => {
    const listener = (_e: IpcRendererEvent, evt: CleanEvent): void => cb(evt)
    ipcRenderer.on(IPC.cleanEvent, listener)
    return () => ipcRenderer.removeListener(IPC.cleanEvent, listener)
  },
  ignoreGet: () => invoke(IPC.ignoreGet),
  ignoreSet: (rules) => invoke(IPC.ignoreSet, rules),
  ignorePickFolder: () => invoke(IPC.ignorePickFolder),
  pickFolder: (title) => invoke(IPC.pickFolder, title),
  cleanerSettingsGet: () => invoke(IPC.cleanerSettingsGet),
  cleanerSettingsSet: (settings) => invoke(IPC.cleanerSettingsSet, settings),
  cleanerHistory: () => invoke(IPC.cleanerHistory),
  diskSpace: () => invoke(IPC.diskSpace),
  appearanceGet: () => invoke(IPC.appearanceGet),
  appearanceSet: (mode) => invoke(IPC.appearanceSet, mode),
  diskList: (path) => invoke(IPC.diskList, path),
  diskSize: (path) => invoke(IPC.diskSize, path),
  diskTrash: (path) => invoke(IPC.diskTrash, path),
  onTrayScan: (cb) => {
    const listener = (): void => cb()
    ipcRenderer.on(IPC.trayScan, listener)
    return () => ipcRenderer.removeListener(IPC.trayScan, listener)
  },
  miseOutdated: (bump) => invoke(IPC.miseOutdated, bump),
  miseUpgrade: (tool, bump) => invoke(IPC.miseUpgrade, tool, bump),
  miseDoctor: () => invoke(IPC.miseDoctor),
  projectTasks: (path) => invoke(IPC.projectTasks, path),
  projectRunTask: (path, task) => invoke(IPC.projectRunTask, path, task),
  projectEnv: (path) => invoke(IPC.projectEnv, path),
  projectEnvSet: (path, key, value) => invoke(IPC.projectEnvSet, path, key, value),
  projectEnvUnset: (path, key) => invoke(IPC.projectEnvUnset, path, key),
  external: (tool) => invoke(IPC.external, tool),
  link: (id) => invoke(IPC.link, id),
  removeBrokenLink: (tool, version) => invoke(IPC.removeBrokenLink, tool, version),
  versionDetails: (tool, version, releasedAt) => invoke(IPC.versionDetails, tool, version, releasedAt)
}

contextBridge.exposeInMainWorld('meezkit', api)
