import type { ReactNode } from 'react'
import { CalendarDays, Download, ExternalLink, Globe, ShieldAlert, ShieldCheck, ShieldX, Trash2, Unlink, X } from 'lucide-react'
import type { InstalledVersion, SupportCycle, VersionDetails } from '@shared/types'
import { api, useResource } from '../store'
import { Badge, Button, Spinner, ToolIcon } from './ui'
import { Markdown } from './Markdown'
import { Modal } from './Modal'

export function formatDay(iso?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

/** Badge for a release line's support status. */
export function SupportBadge({ cycle }: { cycle?: SupportCycle }): ReactNode {
  if (!cycle) return null
  if (cycle.status === 'eol') return <Badge tone="red">EOL</Badge>
  if (cycle.status === 'security') return <Badge tone="amber">Security fixes only</Badge>
  return null
}

function SupportRow({ cycle }: { cycle: SupportCycle }): ReactNode {
  const eol = formatDay(cycle.eolAt)
  const active = formatDay(cycle.activeUntil)
  const [Icon, tone, title, detail] =
    cycle.status === 'eol'
      ? [ShieldX, 'text-red-500', 'End of life', eol ? `No more fixes since ${eol}. Upgrade when you can.` : 'No longer receives fixes.']
      : cycle.status === 'security'
        ? [ShieldAlert, 'text-amber-500', 'Security fixes only', eol ? `Bug fixes have ended. Security fixes until ${eol}.` : 'Bug fixes have ended.']
        : [
            ShieldCheck,
            'text-emerald-500',
            'Active support',
            [active && `Bug fixes until ${active}`, eol && `security fixes until ${eol}`].filter(Boolean).join(', ') + '.'
          ]
  return (
    <div className="flex gap-3">
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} />
      <div>
        <div className="font-medium">
          {title}
          {cycle.isLts && <span className="ml-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">LTS</span>}
          <span className="ml-1.5 text-[11px] font-normal text-neutral-500">{cycle.name} release line</span>
        </div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400">{detail}</div>
      </div>
    </div>
  )
}

export function VersionPanel({
  tool,
  version,
  releasedAt,
  installed,
  recommendedLabel,
  isNew,
  busy,
  onInstall,
  onGlobal,
  onUninstall,
  onClose
}: {
  tool: string
  version: string
  releasedAt?: string
  installed?: InstalledVersion
  recommendedLabel?: string
  isNew?: boolean
  busy?: string
  onInstall: () => void
  onGlobal: () => void
  onUninstall: () => void
  onClose: () => void
}): ReactNode {
  const details = useResource<VersionDetails>(() => api.versionDetails(tool, version, releasedAt), `${tool}@${version}`)
  const d = details.data
  const released = formatDay(d?.releasedAt ?? releasedAt)

  return (
    <Modal
      onClose={onClose}
      aria-label={`${tool} ${version} details`}
      className="m-0 ml-auto h-full max-h-none w-[min(520px,92vw)] flex-col border-l open:flex"
    >
        <header className="flex items-center gap-3 border-b border-black/8 px-5 py-4 dark:border-white/8">
          <ToolIcon tool={tool} size={34} />
          <div className="min-w-0 flex-1">
            <div className="selectable truncate font-mono text-[16px] font-semibold">
              {tool}@{version}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {installed && <Badge tone="green">Installed</Badge>}
              {installed?.isGlobal && (
                <Badge tone="accent">
                  <Globe className="size-3" /> Global
                </Badge>
              )}
              {recommendedLabel && <Badge tone="green">{recommendedLabel}</Badge>}
              {isNew && <Badge tone="amber">New</Badge>}
              {d?.node?.lts && <Badge tone="green">LTS “{d.node.lts}”</Badge>}
              {d?.node?.security && <Badge tone="red">Security release</Badge>}
              <SupportBadge cycle={d?.cycle} />
            </div>
          </div>
          <Button variant="ghost" data-autofocus aria-label="Close" onClick={onClose} icon={<X className="size-4" />} />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="space-y-3 text-[13px]">
            <div className="flex gap-3">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-neutral-400" />
              <div>
                <div className="font-medium">{released ? `Released ${released}` : 'Release date unknown'}</div>
                {d?.node?.npm && <div className="text-xs text-neutral-500">Ships with npm {d.node.npm}</div>}
              </div>
            </div>
            {d?.cycle && <SupportRow cycle={d.cycle} />}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {!installed ? (
              <Button variant="primary" loading={busy === 'install'} icon={<Download className="size-3.5" />} onClick={onInstall}>
                Install
              </Button>
            ) : (
              <>
                {!installed.isGlobal && (
                  <Button loading={busy === 'global'} icon={<Globe className="size-3.5" />} onClick={onGlobal}>
                    Set Global
                  </Button>
                )}
                <Button
                  variant="danger"
                  loading={busy === 'uninstall'}
                  icon={installed.linkedTo ? <Unlink className="size-3.5" /> : <Trash2 className="size-3.5" />}
                  onClick={onUninstall}
                >
                  {installed.linkedTo ? 'Unlink' : 'Uninstall'}
                </Button>
              </>
            )}
          </div>

          <div className="mt-6 border-t border-black/8 pt-4 dark:border-white/8">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">Release notes</h3>
              {(d?.notes?.url || d?.notesUrl) && (
                <a
                  href={d?.notes?.url ?? d?.notesUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-xs text-accent hover:underline dark:text-violet-300"
                >
                  {d?.notes ? d.notes.source : 'Read the release notes'} <ExternalLink className="size-3" />
                </a>
              )}
            </div>
            {details.loading && !d ? (
              <div className="flex items-center gap-2 py-6 text-xs text-neutral-500">
                <Spinner /> Loading release notes…
              </div>
            ) : details.error ? (
              <p className="text-xs text-red-500">{details.error}</p>
            ) : d?.notes ? (
              <Markdown source={d.notes.markdown} />
            ) : (
              <p className="text-xs leading-relaxed text-neutral-500">
                {d?.notesError ??
                  (d?.notesUrl
                    ? `${tool} publishes its release notes on its website. Use the link above to read them.`
                    : 'No release notes are available for this version.')}
              </p>
            )}
          </div>
        </div>
    </Modal>
  )
}
