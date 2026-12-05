import { useMemo, useState, type ReactNode } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { api, useApp, useResource } from '../../store'
import { useConfirm } from '../ConfirmDialog'
import { SupportBadge, VersionPanel, formatDay } from '../VersionPanel'
import { cycleFor, isStable } from '@shared/versions'
import { Badge, Button, Panel, SearchInput, SectionHeader, Spinner, Toggle, ToolIcon } from '../ui'
import type { Action } from './types'
import { ExternalSection } from './ExternalSection'
import { RecommendedCard } from './RecommendedCard'
import { InstalledRow } from './InstalledRow'

const PAGE = 200

export function ToolDetail({ tool }: { tool: string }): ReactNode {
  const { notify } = useApp()
  const confirm = useConfirm()
  const installed = useResource(() => api.installed(tool), tool)
  const external = useResource(() => api.external(tool), tool)
  const remote = useResource(() => api.remote(tool), tool)
  const [busy, setBusy] = useState<Record<string, Action>>({})
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [showHeldBack, setShowHeldBack] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [openVersion, setOpenVersion] = useState<string | null>(null)

  const installedSet = useMemo(() => new Set((installed.data ?? []).map((v) => v.version)), [installed.data])
  const globalVersion = installed.data?.find((v) => v.isGlobal)?.version

  const recommended = remote.data?.recommended ?? null
  const heldBack = useMemo(() => new Set(remote.data?.heldBack ?? []), [remote.data])

  const available = useMemo(() => {
    // Releases mise holds back (minimum_release_age) stay hidden unless asked for.
    const all = (remote.data?.versions ?? []).filter((v) => showHeldBack || !heldBack.has(v))
    const stable = showAll ? all : all.filter(isStable)
    // Some backends (e.g. java vendors) have no "clean" versions — fall back to all.
    const base = stable.length ? stable : all
    const q = query.trim().toLowerCase()
    return q ? base.filter((v) => v.toLowerCase().includes(q)) : base
  }, [remote.data, heldBack, showAll, showHeldBack, query])

  const run = async (action: Action, version: string): Promise<void> => {
    const key = version
    if (action === 'uninstall') {
      const v = installed.data?.find((x) => x.version === version)
      const ok = await confirm(
        v?.linkedTo
          ? {
              title: `Unlink ${tool}@${version} from mise?`,
              message: 'Only the link is removed. The original files stay where they are:',
              detail: v.linkedTo,
              warning: version === globalVersion ? 'This is your global version; the global config will still reference it.' : undefined,
              confirmLabel: 'Unlink'
            }
          : {
              title: `Uninstall ${tool}@${version}?`,
              message: 'This deletes the installed files:',
              detail: v?.installPath,
              warning: version === globalVersion ? 'This is your global version; the global config will still reference it.' : undefined,
              confirmLabel: 'Uninstall',
              tone: 'danger'
            }
      )
      if (!ok) return
    }
    setBusy((b) => ({ ...b, [key]: action }))
    const fn = action === 'install' ? api.install : action === 'uninstall' ? api.uninstall : api.setGlobal
    const res = await fn(tool, version)
    setBusy((b) => {
      const next = { ...b }
      delete next[key]
      return next
    })
    if (!res.ok) notify('error', res.error)
    else if (!res.data.ok) notify('error', `${tool}@${version}: command failed (exit ${res.data.code}). See Terminal Output.`)
    else {
      const verbs: Record<Action, string> = { install: 'Installed', uninstall: 'Uninstalled', global: 'Set global' }
      notify('success', `${verbs[action]} ${tool}@${version}`)
    }
    await Promise.all([installed.reload(), external.reload()])
  }

  const link = async (id: string, version: string): Promise<void> => {
    setBusy((b) => ({ ...b, [`link:${id}`]: 'install' }))
    const res = await api.link(id)
    setBusy((b) => {
      const next = { ...b }
      delete next[`link:${id}`]
      return next
    })
    if (!res.ok) notify('error', res.error)
    else if (!res.data.ok) notify('error', `Linking ${tool}@${version} failed (exit ${res.data.code}). See Terminal Output.`)
    else notify('success', `Linked ${tool}@${version} into mise. You can now set it global or pin it to projects.`)
    await Promise.all([installed.reload(), external.reload()])
  }

  const removeBroken = async (version: string): Promise<void> => {
    const res = await api.removeBrokenLink(tool, version)
    if (!res.ok) notify('error', res.error)
    else notify('success', `Removed the broken ${tool}@${version} link`)
    await external.reload()
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        <div className="flex items-center gap-3">
          <ToolIcon tool={tool} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight">{tool}</h2>
            <div className="text-xs text-neutral-500">
              {globalVersion ? (
                <>
                  Global version <span className="font-mono">{globalVersion}</span>
                </>
              ) : (
                'No global version set'
              )}
              {' · '}
              {installed.data?.length ?? 0} installed
            </div>
          </div>
          <Button
            icon={<RefreshCw className="size-3.5" />}
            onClick={() => {
              installed.reload()
              remote.reload()
            }}
          >
            Refresh
          </Button>
        </div>

        {recommended && (
          <RecommendedCard
            tool={tool}
            rec={recommended}
            installed={installedSet.has(recommended.version)}
            isGlobal={globalVersion === recommended.version}
            busy={busy[recommended.version]}
            onInstall={() => run('install', recommended.version)}
            onGlobal={() => run('global', recommended.version)}
          />
        )}

        <section>
          <SectionHeader title="Installed versions" />
          <Panel>
            {installed.loading && !installed.data ? (
              <div className="flex justify-center p-6 text-neutral-400">
                <Spinner />
              </div>
            ) : installed.error ? (
              <div className="selectable p-4 text-xs text-red-500">{installed.error}</div>
            ) : installed.data?.length ? (
              installed.data.map((v) => (
                <InstalledRow
                  key={v.version}
                  v={v}
                  cycleBadge={<SupportBadge cycle={cycleFor(v.version, remote.data?.cycles ?? [])} />}
                  onDetails={() => setOpenVersion(v.version)}
                  busy={busy[v.version]}
                  onGlobal={() => run('global', v.version)}
                  onUninstall={() => run('uninstall', v.version)}
                />
              ))
            ) : (
              <div className="p-5 text-center text-xs text-neutral-500">
                No versions of {tool} installed yet. Pick one below.
              </div>
            )}
          </Panel>
        </section>

        {external.data && (external.data.installs.length > 0 || external.data.broken.length > 0) && (
          <ExternalSection
            data={external.data}
            busy={busy}
            onLink={link}
            onRemoveBroken={removeBroken}
          />
        )}

        <section>
          <SectionHeader title={`Available versions${remote.data ? ` (${available.length})` : ''}`}>
            {heldBack.size > 0 && (
              <Toggle
                checked={showHeldBack}
                onChange={setShowHeldBack}
                label={`Show ${heldBack.size} new release${heldBack.size === 1 ? '' : 's'}`}
              />
            )}
            <Toggle checked={showAll} onChange={setShowAll} label="Show pre-releases" />
            <SearchInput
              value={query}
              onChange={(v) => {
                setQuery(v)
                setLimit(PAGE)
              }}
              placeholder="Filter versions…"
              className="w-44"
            />
          </SectionHeader>
          <Panel>
            {remote.loading && !remote.data ? (
              <div className="flex items-center justify-center gap-2 p-6 text-xs text-neutral-400">
                <Spinner /> Fetching versions from mise…
              </div>
            ) : remote.error ? (
              <div className="selectable p-4 text-xs whitespace-pre-wrap text-red-500">{remote.error}</div>
            ) : available.length === 0 ? (
              <div className="p-5 text-center text-xs text-neutral-500">No matching versions.</div>
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
                  {available.slice(0, limit).map((v) => {
                    const isInstalled = installedSet.has(v)
                    const b = busy[v]
                    return (
                      <div
                        key={v}
                        className="flex items-center justify-between gap-2 border-b border-black/5 px-3 py-1.5 dark:border-white/5"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <button
                            onClick={() => setOpenVersion(v)}
                            title={
                              (remote.data?.dates[v] ? `Released ${formatDay(remote.data.dates[v])}. ` : '') +
                              'Click for details and release notes'
                            }
                            className="truncate font-mono text-[12px] hover:text-accent hover:underline dark:hover:text-violet-300"
                          >
                            {v}
                          </button>
                          {cycleFor(v, remote.data?.cycles ?? [])?.status === 'eol' && <Badge tone="red">EOL</Badge>}
                          {v === recommended?.version && <Badge tone="green">{recommended.label === 'LTS' ? 'LTS' : 'Stable'}</Badge>}
                          {heldBack.has(v) && v !== recommended?.version && (
                            <span title="Released in the last few days. mise holds new releases back by default (minimum_release_age).">
                              <Badge tone="amber">New</Badge>
                            </span>
                          )}
                        </span>
                        {isInstalled ? (
                          <Badge tone="green">Installed</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={b === 'install'}
                            icon={<Download className="size-3" />}
                            onClick={() => run('install', v)}
                          >
                            {b === 'install' ? 'Installing' : 'Install'}
                          </Button>
                        )}
                      </div>
                    )
                  })}
                </div>
                {available.length > limit && (
                  <div className="p-2 text-center">
                    <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + PAGE)}>
                      Show more ({available.length - limit} remaining)
                    </Button>
                  </div>
                )}
              </>
            )}
          </Panel>
        </section>
      </div>

      {openVersion && (
        <VersionPanel
          tool={tool}
          version={openVersion}
          releasedAt={remote.data?.dates[openVersion]}
          installed={installed.data?.find((v) => v.version === openVersion)}
          recommendedLabel={openVersion === recommended?.version ? recommended.label : undefined}
          isNew={heldBack.has(openVersion)}
          busy={busy[openVersion]}
          onInstall={() => run('install', openVersion)}
          onGlobal={() => run('global', openVersion)}
          onUninstall={() => run('uninstall', openVersion)}
          onClose={() => setOpenVersion(null)}
        />
      )}
    </div>
  )
}

