import { type ReactNode } from 'react'
import { BadgeCheck, Download, Globe } from 'lucide-react'
import type { RecommendedVersion } from '@shared/types'
import { Badge, Button, SectionHeader } from '../ui'
import type { Action } from './types'

function formatDate(iso?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function RecommendedCard({
  tool,
  rec,
  installed,
  isGlobal,
  busy,
  onInstall,
  onGlobal
}: {
  tool: string
  rec: RecommendedVersion
  installed: boolean
  isGlobal: boolean
  busy?: Action
  onInstall: () => void
  onGlobal: () => void
}): ReactNode {
  const released = formatDate(rec.releasedAt)
  return (
    <section>
      <SectionHeader title="Recommended" />
      <div className="flex items-center gap-4 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3.5">
        <BadgeCheck className="size-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
              {rec.label}
            </span>
            <span className="selectable font-mono text-[15px] font-semibold">
              {tool}@{rec.version}
            </span>
            {installed && <Badge tone="green">Installed</Badge>}
            {isGlobal && (
              <Badge tone="accent">
                <Globe className="size-3" /> Global
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {rec.detail}
            {released && ` Released ${released}.`}
          </div>
        </div>
        {!installed ? (
          <Button
            variant="primary"
            loading={busy === 'install'}
            icon={<Download className="size-3.5" />}
            onClick={onInstall}
          >
            Install
          </Button>
        ) : (
          !isGlobal && (
            <Button loading={busy === 'global'} icon={<Globe className="size-3.5" />} onClick={onGlobal}>
              Set Global
            </Button>
          )
        )}
      </div>
    </section>
  )
}

