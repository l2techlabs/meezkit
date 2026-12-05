// mise "Updates" and "Doctor" pages.
import { useState, type ReactNode } from 'react'
import { ArrowUpCircle, CircleCheck, CircleX, RotateCcw, Stethoscope } from 'lucide-react'
import type { OutdatedTool } from '@shared/types'
import { api, useApp, useResource } from '../store'
import { Badge, Button, EmptyState, Panel, SectionHeader, Spinner, ToolIcon, tildify } from './ui'

function OutdatedList({
  tools,
  bump,
  busy,
  onUpgrade
}: {
  tools: OutdatedTool[]
  bump: boolean
  busy: string | null
  onUpgrade: (tool: string, bump: boolean) => void
}): ReactNode {
  return (
    <Panel>
      {tools.map((t) => (
        <div key={t.tool} className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
          <ToolIcon tool={t.tool} size={24} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[12.5px]">
              <span className="font-medium">{t.tool}</span>
              <span className="font-mono text-neutral-500">{t.current}</span>
              <span className="text-neutral-400">→</span>
              <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">{t.latest}</span>
              {bump && <Badge tone="amber">new major</Badge>}
            </div>
            <div className="truncate text-[11px] text-neutral-500">
              {t.requested && `requested ${t.requested}`}
              {t.source && ` · ${tildify(t.source)}`}
            </div>
          </div>
          <Button size="sm" variant={bump ? 'secondary' : 'primary'} loading={busy === t.tool} disabled={!!busy} onClick={() => onUpgrade(t.tool, bump)}>
            {bump ? `Upgrade to ${t.latest}` : 'Upgrade'}
          </Button>
        </div>
      ))}
    </Panel>
  )
}

export function UpdatesView(): ReactNode {
  const { notify } = useApp()
  const inRange = useResource(() => api.miseOutdated(false), 'updates')
  const majors = useResource(() => api.miseOutdated(true), 'updates')
  const [busy, setBusy] = useState<string | null>(null)

  const upgrade = async (tool: string | null, bump: boolean): Promise<void> => {
    setBusy(tool ?? '*')
    const res = await api.miseUpgrade(tool, bump)
    setBusy(null)
    if (!res.ok) notify('error', res.error)
    else if (!res.data.ok) notify('error', `Upgrade failed (exit ${res.data.code}). See Terminal Output.`)
    else notify('success', tool ? `${tool} upgraded` : 'All tools upgraded')
    await Promise.all([inRange.reload(), majors.reload()])
  }

  const loading = (inRange.loading && !inRange.data) || (majors.loading && !majors.data)
  const minor = inRange.data ?? []
  const inRangeNames = new Set(minor.map((t) => t.tool))
  // --bump also lists in-range upgrades; show those only once.
  const major = (majors.data ?? []).filter((t) => !inRangeNames.has(t.tool) || minor.find((m) => m.tool === t.tool)?.latest !== t.latest)

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight">Tool updates</h2>
            <p className="text-xs text-neutral-500">Newer versions of the tools your mise configs use.</p>
          </div>
          <Button icon={<RotateCcw className="size-3.5" />} loading={inRange.loading || majors.loading} onClick={() => Promise.all([inRange.reload(), majors.reload()])}>
            Check again
          </Button>
          <Button variant="primary" icon={<ArrowUpCircle className="size-3.5" />} disabled={!minor.length || !!busy} loading={busy === '*'} onClick={() => upgrade(null, false)}>
            Upgrade all
          </Button>
        </div>

        {loading ? (
          <Panel className="flex h-40 items-center justify-center gap-2 text-xs text-neutral-500">
            <Spinner /> Checking for newer versions…
          </Panel>
        ) : inRange.error ? (
          <Panel className="px-4 py-3 text-xs text-red-500">{inRange.error}</Panel>
        ) : (
          <>
            <section>
              <SectionHeader title="Within the versions you asked for" />
              {minor.length ? (
                <OutdatedList tools={minor} bump={false} busy={busy} onUpgrade={upgrade} />
              ) : (
                <Panel className="h-28">
                  <EmptyState icon={<CircleCheck className="size-6 text-emerald-500" />} title="Everything is up to date" />
                </Panel>
              )}
            </section>
            {major.length > 0 && (
              <section>
                <SectionHeader title="New major versions" />
                <p className="mb-2 text-[11px] text-neutral-500">Upgrading rewrites the version in the config file, e.g. node 22 → 26. Check release notes first.</p>
                <OutdatedList tools={major} bump busy={busy} onUpgrade={upgrade} />
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function DoctorView(): ReactNode {
  const report = useResource(() => api.miseDoctor(), 'doctor')
  const d = report.data
  const problems = d ? /problem|warning|error/i.test(d.text) && !/no problems found/i.test(d.text) : false
  const check = (ok: boolean, label: string, hint: string): ReactNode => (
    <div className="flex items-start gap-2.5 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
      {ok ? <CircleCheck className="mt-px size-4 shrink-0 text-emerald-500" /> : <CircleX className="mt-px size-4 shrink-0 text-amber-500" />}
      <div>
        <div className="text-[12.5px] font-medium">{label}</div>
        <div className="text-[11px] text-neutral-500">{hint}</div>
      </div>
    </div>
  )
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        <div className="flex items-center gap-3">
          <Stethoscope className="size-6 text-accent" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight">mise doctor</h2>
            <p className="text-xs text-neutral-500">{d ? (problems ? 'mise found something worth a look.' : 'No problems found.') : 'Checking your setup…'}</p>
          </div>
          <Button icon={<RotateCcw className="size-3.5" />} loading={report.loading} onClick={report.reload}>
            Run again
          </Button>
        </div>
        {report.error && <Panel className="px-4 py-3 text-xs text-red-500">{report.error}</Panel>}
        {!d && report.loading && (
          <Panel className="flex h-40 items-center justify-center gap-2 text-xs text-neutral-500">
            <Spinner /> Running mise doctor…
          </Panel>
        )}
        {d && (
          <>
            <Panel>
              {check(true, `mise ${d.version.split(' ')[0]}`, d.selfUpdateAvailable ? 'A newer mise is available.' : 'Installed and running.')}
              {check(d.activated || d.shimsOnPath, 'Shell integration', d.activated ? 'mise is activated in your shell.' : d.shimsOnPath ? 'mise shims are on your PATH.' : 'Not activated: set it up from the banner on the Runtimes page.')}
              {check(d.configFiles.length > 0, `${d.configFiles.length} config file${d.configFiles.length === 1 ? '' : 's'}`, d.configFiles.slice(0, 3).map(tildify).join(' · ') || 'No mise.toml found from your home folder.')}
            </Panel>
            <section>
              <SectionHeader title="Full report" />
              <pre className="selectable max-h-[28rem] overflow-auto rounded-lg border border-black/8 bg-black/[0.03] p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap dark:border-white/8 dark:bg-white/[0.03]">
                {d.text}
              </pre>
            </section>
          </>
        )}
      </div>
    </div>
  )
}
