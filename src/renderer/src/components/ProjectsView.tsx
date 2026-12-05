import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Download, FolderGit2, FolderOpen, FolderPlus, FolderSearch, PinOff, RefreshCw, ShieldCheck, Sparkles, TriangleAlert, X } from 'lucide-react'
import type { DetectedVersion, DiscoveredProject, JobResult, ProjectInfo, Result } from '@shared/types'
import { api, useApp, useResource } from '../store'
import { useConfirm } from './ConfirmDialog'
import { Badge, Button, EmptyState, Panel, SectionHeader, Spinner, ToolIcon, cn, tildify } from './ui'
import { ProjectEnvSection, ProjectTasks } from './ProjectExtras'
import { DetectedSection, PinForm } from './ProjectSetup'
import { defaultPlan, describePlan, loadLinkChoices, type Choice, type PinJob } from './projectPlan'
import { IdeSection } from './ProjectIde'
import { Modal } from './Modal'

export function ProjectsView(): ReactNode {
  const { notify } = useApp()
  const confirm = useConfirm()
  const projects = useResource(() => api.projectsList(), 'projects')
  const [selected, setSelected] = useState<string | null>(null)

  const list = projects.data ?? []
  const current = selected && list.includes(selected) ? selected : list[0]

  const addProject = async (): Promise<void> => {
    const before = new Set(list)
    const res = await api.projectsAdd()
    if (!res.ok) return notify('error', res.error)
    await projects.reload()
    const added = res.data.find((p) => !before.has(p))
    if (added) setSelected(added)
  }

  const [finding, setFinding] = useState<DiscoveredProject[] | null | 'loading'>(null)
  const [bulk, setBulk] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const findProjects = async (): Promise<void> => {
    setFinding('loading')
    const res = await api.projectsDiscover()
    if (!res.ok) {
      setFinding(null)
      return notify('error', res.error)
    }
    setFinding(res.data)
  }

  /** Runs every project's default "Set up all" plan after one confirmation. */
  const setUpAllProjects = async (): Promise<void> => {
    setBulk(true)
    try {
      const inst = await api.allInstalled()
      const installed = inst.ok ? inst.data : {}
      const links: Record<string, Choice[]> = {}
      const plans: { path: string; jobs: PinJob[] }[] = []
      for (const p of list) {
        const [info, det] = await Promise.all([api.projectInspect(p), api.projectDetect(p)])
        if (!info.exists || info.untrusted || !det.ok) continue
        for (const t of new Set(det.data.map((d) => d.tool))) links[t] ??= await loadLinkChoices(t)
        const jobs = defaultPlan(det.data, info.tools, installed, links)
        if (jobs.length) plans.push({ path: p, jobs })
      }
      if (!plans.length) return notify('success', 'Every project is already set up.')
      const total = plans.reduce((n, p) => n + p.jobs.length, 0)
      const ok = await confirm({
        title: `Set up ${plans.length === 1 ? '1 project' : `${plans.length} projects`}?`,
        message: 'MeezKit will write these versions. Anything not on this computer yet is downloaded.',
        detail: plans
          .map((p) => `${p.path.split(/[\\/]/).pop()}\n${describePlan(p.jobs, p.path).replace(/^/gm, '  ')}`)
          .join('\n\n'),
        confirmLabel: total === 1 ? 'Write 1 pin' : `Write ${total} pins`
      })
      if (!ok) return
      const linked = new Set<string>()
      for (const { path, jobs } of plans) {
        for (const j of jobs) {
          if (j.linkId && !linked.has(j.linkId)) {
            linked.add(j.linkId)
            const l = await api.link(j.linkId)
            if (!l.ok || !l.data.ok) return notify('error', l.ok ? `Linking ${j.tool} failed. See Terminal Output.` : l.error)
          }
          const res = await api.projectUse(path, j.tool, j.version, j.dir)
          if (!res.ok || !res.data.ok) {
            return notify('error', `${path.split(/[\\/]/).pop()}: ${res.ok ? `pinning ${j.tool} failed. See Terminal Output.` : res.error}`)
          }
        }
      }
      notify('success', `Set up ${plans.length === 1 ? '1 project' : `${plans.length} projects`}`)
    } finally {
      setBulk(false)
      setRefreshKey((k) => k + 1)
    }
  }

  const removeProject = async (path: string): Promise<void> => {
    const ok = await confirm({
      title: 'Stop tracking this project?',
      message: 'It’s removed from MeezKit’s list. No files are changed.',
      detail: path,
      confirmLabel: 'Stop tracking'
    })
    if (!ok) return
    const res = await api.projectsRemove(path)
    if (!res.ok) notify('error', res.error)
    await projects.reload()
  }

  return (
    <div className="flex h-full">
      <div className="flex w-64 shrink-0 flex-col border-r border-black/8 dark:border-white/8">
        <div className="flex-1 overflow-y-auto p-2">
          {list.map((p) => (
            <div
              key={p}
              onClick={() => setSelected(p)}
              className={cn(
                'group flex items-center gap-2.5 rounded-md px-2 py-1.5',
                p === current ? 'bg-accent/10 dark:bg-accent/20' : 'hover:bg-black/4 dark:hover:bg-white/5'
              )}
            >
              <FolderGit2 className={cn('size-4 shrink-0', p === current ? 'text-accent' : 'text-neutral-400')} />
              <div className="min-w-0 flex-1">
                <div className={cn('truncate', p === current && 'font-medium')}>{p.split('/').pop()}</div>
                <div className="truncate text-[11px] text-neutral-500">{tildify(p)}</div>
              </div>
              <button
                title="Stop tracking"
                onClick={(e) => {
                  e.stopPropagation()
                  removeProject(p)
                }}
                className="invisible rounded p-0.5 text-neutral-400 group-hover:visible hover:bg-black/8 hover:text-neutral-700 dark:hover:bg-white/10"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1.5 border-t border-black/8 p-2 dark:border-white/8">
          {list.length > 1 && (
            <Button className="w-full" icon={<Sparkles className="size-3.5" />} loading={bulk} onClick={setUpAllProjects}>
              Set Up All Projects
            </Button>
          )}
          <Button className="w-full" icon={<FolderSearch className="size-3.5" />} loading={finding === 'loading'} onClick={findProjects}>
            Find Projects
          </Button>
          <Button className="w-full" icon={<FolderPlus className="size-3.5" />} onClick={addProject}>
            Add Project Folder
          </Button>
        </div>
        {finding && finding !== 'loading' && (
          <DiscoverModal
            found={finding}
            onClose={() => setFinding(null)}
            onAdd={async (paths) => {
              const res = await api.projectsAddMany(paths)
              setFinding(null)
              if (!res.ok) return notify('error', res.error)
              await projects.reload()
              notify('success', paths.length === 1 ? 'Added 1 project' : `Added ${paths.length} projects`)
            }}
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {current ? (
          <ProjectDetail key={`${current}|${refreshKey}`} path={current} />
        ) : (
          !projects.loading && (
            <EmptyState icon={<FolderGit2 className="size-8" />} title="No projects yet">
              Add a project folder to see which tool versions it uses and pin versions into its{' '}
              <span className="font-mono">mise.toml</span>.
            </EmptyState>
          )
        )}
      </div>
    </div>
  )
}

function ProjectDetail({ path }: { path: string }): ReactNode {
  const { notify } = useApp()
  const [info, setInfo] = useState<ProjectInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [detected, setDetected] = useState<DetectedVersion[] | null>(null)
  const [preset, setPreset] = useState<{ tool: string; nonce: number }>()
  const [ideVersion, setIdeVersion] = useState(0)
  const installed = useResource(() => api.allInstalled(), path)

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    const [inspected, found] = await Promise.all([api.projectInspect(path), api.projectDetect(path)])
    setInfo(inspected)
    setDetected(found.ok ? found.data : [])
    setLoading(false)
  }, [path])
  useEffect(() => {
    load()
  }, [load])

  /** Runs mise commands one after another, stopping at the first failure. */
  const runJobs = async (key: string, fns: (() => Promise<Result<JobResult>>)[], success: string): Promise<void> => {
    setBusy(key)
    let failed = false
    for (const fn of fns) {
      const res = await fn()
      if (!res.ok) notify('error', res.error)
      else if (!res.data.ok) notify('error', `Command failed (exit ${res.data.code}). See Terminal Output.`)
      else continue
      failed = true
      break
    }
    setBusy(null)
    if (!failed) notify('success', success)
    await Promise.all([load(), installed.reload()])
    setIdeVersion((v) => v + 1)
  }
  const runJob = (key: string, fn: () => Promise<Result<JobResult>>, success: string): Promise<void> =>
    runJobs(key, [fn], success)
  /** Links installs found outside mise first (once each), so pinning them downloads nothing. */
  const pin = (key: string, jobs: PinJob[], success: string): Promise<void> => {
    const links = [...new Set(jobs.map((j) => j.linkId).filter((id): id is string => !!id))]
    return runJobs(
      key,
      [...links.map((id) => () => api.link(id)), ...jobs.map((j) => () => api.projectUse(path, j.tool, j.version, j.dir))],
      success
    )
  }

  const pinned = info?.tools.filter((t) => t.pinnedHere) ?? []
  const missing = info?.tools.filter((t) => !t.installed) ?? []
  const inherited = info?.tools.filter((t) => !t.pinnedHere) ?? []

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent/12 text-accent">
            <FolderGit2 className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold tracking-tight">{path.split('/').pop()}</h2>
            <button
              onClick={() => api.revealPath(path)}
              className="flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-neutral-500 hover:text-accent"
            >
              <FolderOpen className="size-3 shrink-0" />
              {tildify(path)}
            </button>
          </div>
          <Button icon={<RefreshCw className="size-3.5" />} onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>

        {missing.length > 0 && !info?.untrusted && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            <Download className="size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <b>
                {missing.length === 1 ? '1 tool isn’t installed yet' : `${missing.length} tools aren’t installed yet`}:
              </b>{' '}
              <span className="font-mono">{missing.map((t) => `${t.tool}@${t.version}`).join(', ')}</span>
            </div>
            <Button
              size="sm"
              variant="primary"
              icon={<Download className="size-3" />}
              loading={busy === 'install'}
              disabled={!!busy}
              onClick={() =>
                runJob('install', () => api.projectInstall(path), `Installed ${missing.length === 1 ? '1 tool' : `${missing.length} tools`}`)
              }
            >
              Install missing
            </Button>
          </div>
        )}

        {info?.untrusted && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
            <TriangleAlert className="size-4 shrink-0" />
            <div className="flex-1">
              This project’s mise config isn’t trusted yet, so mise won’t read it.
            </div>
            <Button
              size="sm"
              icon={<ShieldCheck className="size-3" />}
              loading={busy === 'trust'}
              onClick={() => runJob('trust', () => api.projectTrust(path), 'Project trusted')}
            >
              Trust
            </Button>
          </div>
        )}
        {info?.error && !info.untrusted && (
          <div className="selectable rounded-lg border border-red-500/25 bg-red-500/8 px-4 py-3 text-xs whitespace-pre-wrap text-red-600 dark:text-red-400">
            {info.error}
          </div>
        )}

        {info?.exists && (
          <DetectedSection
            path={path}
            detected={detected}
            tools={info.tools}
            installed={installed.data}
            busy={busy}
            onPin={pin}
            onPickManually={(tool) => setPreset((p) => ({ tool, nonce: (p?.nonce ?? 0) + 1 }))}
          />
        )}

        <PinForm
          installed={installed.data}
          preset={preset}
          busy={busy === 'pin'}
          onPin={(tool, version) => pin('pin', [{ tool, version }], `Pinned ${tool}@${version}`)}
        />

        <section>
          <SectionHeader title="Pinned in this project" />
          <Panel>
            {loading && !info ? (
              <div className="flex justify-center p-6 text-neutral-400">
                <Spinner />
              </div>
            ) : pinned.length === 0 ? (
              <div className="p-5 text-center text-xs text-neutral-500">
                Nothing pinned yet. Use the form above to write a version into <span className="font-mono">mise.toml</span>.
              </div>
            ) : (
              pinned.map((t) => (
                <div
                  key={t.tool}
                  className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5"
                >
                  <ToolIcon tool={t.tool} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{t.tool}</span>
                      <span className="selectable font-mono text-[12.5px]">{t.version}</span>
                      {t.installed ? <Badge tone="green">Installed</Badge> : <Badge tone="amber">Missing</Badge>}
                    </div>
                    <div className="truncate font-mono text-[11px] text-neutral-500">
                      {t.sourcePath ? tildify(t.sourcePath) : ''}
                      {t.requestedVersion && t.requestedVersion !== t.version && ` · requested ${t.requestedVersion}`}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<PinOff className="size-3" />}
                    loading={busy === `unpin:${t.tool}`}
                    disabled={!!busy}
                    onClick={() =>
                      runJob(
                        `unpin:${t.tool}`,
                        () => api.projectUnuse(path, t.tool, t.sourcePath ?? ''),
                        `Unpinned ${t.tool}`
                      )
                    }
                  >
                    Unpin
                  </Button>
                </div>
              ))
            )}
          </Panel>
        </section>

        {inherited.length > 0 && (
          <section>
            <SectionHeader title="Inherited (global or parent folders)" />
            <Panel>
              {inherited.map((t) => (
                <div
                  key={t.tool}
                  className="flex items-center gap-3 border-b border-black/5 px-4 py-2 last:border-b-0 dark:border-white/5"
                >
                  <ToolIcon tool={t.tool} size={22} />
                  <span className="w-24 truncate">{t.tool}</span>
                  <span className="selectable font-mono text-[12.5px]">{t.version}</span>
                  {!t.installed && <Badge tone="amber">Missing</Badge>}
                  <span className="ml-auto truncate font-mono text-[11px] text-neutral-500">
                    {t.sourcePath ? tildify(t.sourcePath) : ''}
                  </span>
                </div>
              ))}
            </Panel>
          </section>
        )}

        {info?.exists && !info.untrusted && <IdeSection path={path} version={ideVersion} />}

        {info?.exists && !info.untrusted && (
          <>
            <ProjectTasks path={path} />
            <ProjectEnvSection path={path} />
          </>
        )}
      </div>
    </div>
  )
}

function DiscoverModal({
  found,
  onClose,
  onAdd
}: {
  found: DiscoveredProject[]
  onClose: () => void
  onAdd: (paths: string[]) => void
}): ReactNode {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(found.map((p) => p.path)))
  const toggle = (p: string): void =>
    setPicked((s) => {
      const next = new Set(s)
      if (next.has(p)) next.delete(p)
      else next.add(p)
      return next
    })

  return (
    <Modal
      onClose={onClose}
      aria-label="Find projects"
      className="mx-auto mt-[12vh] mb-auto max-h-[70vh] w-[min(560px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border open:flex dark:bg-neutral-800"
    >
      <div className="border-b border-black/8 p-3 dark:border-white/8">
        <div className="font-semibold">Projects on this computer</div>
        <div className="text-xs text-neutral-500">
          Git repositories in your code folders (Developer, Projects, code…) whose files ask for a runtime.
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {found.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500">No new projects found.</div>
        ) : (
          found.map((p) => (
            <label key={p.path} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 hover:bg-black/4 dark:hover:bg-white/5">
              <input type="checkbox" checked={picked.has(p.path)} onChange={() => toggle(p.path)} className="accent-accent" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{p.path.split(/[\\/]/).pop()}</div>
                <div className="truncate font-mono text-[11px] text-neutral-500">{tildify(p.path)}</div>
              </div>
              <div className="flex gap-1">
                {p.tools.map((t) => (
                  <ToolIcon key={t} tool={t} size={18} />
                ))}
              </div>
            </label>
          ))
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-black/8 p-3 dark:border-white/8">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={picked.size === 0} onClick={() => onAdd([...picked])}>
          {picked.size === 1 ? 'Add 1 project' : `Add ${picked.size} projects`}
        </Button>
      </div>
    </Modal>
  )
}
