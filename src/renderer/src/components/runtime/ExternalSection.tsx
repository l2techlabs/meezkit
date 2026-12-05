import { type ReactNode } from 'react'
import { FolderOpen, Link2, Link2Off, Trash2 } from 'lucide-react'
import type { ExternalInstalls } from '@shared/types'
import { api } from '../../store'
import { Badge, Button, Panel, SectionHeader, tildify, REVEAL_LABEL } from '../ui'
import type { Action } from './types'

export function ExternalSection({
  data,
  busy,
  onLink,
  onRemoveBroken
}: {
  data: ExternalInstalls
  busy: Record<string, Action>
  onLink: (id: string, version: string) => void
  onRemoveBroken: (version: string) => void
}): ReactNode {
  return (
    <section>
      <SectionHeader title="Found outside mise" />
      <Panel>
        {data.installs.map((x) => (
          <div
            key={x.id}
            className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="selectable font-mono text-[13px] font-medium">{x.version}</span>
                <Badge>{x.source}</Badge>
              </div>
              <button
                onClick={() => api.revealPath(x.path)}
                title={REVEAL_LABEL}
                className="mt-0.5 flex max-w-full items-center gap-1 truncate text-[11px] text-neutral-500 hover:text-accent"
              >
                <FolderOpen className="size-3 shrink-0" />
                <span className="truncate font-mono">{tildify(x.path)}</span>
              </button>
            </div>
            {x.status === 'linked' ? (
              <Badge tone="green">
                <Link2 className="size-3" /> Linked
              </Badge>
            ) : x.status === 'version-taken' ? (
              <span title={`mise already has a ${x.version}. Unlink or uninstall it first to link this one instead.`}>
                <Badge tone="neutral">mise has {x.version}</Badge>
              </span>
            ) : (
              <Button
                size="sm"
                loading={busy[`link:${x.id}`] === 'install'}
                icon={<Link2 className="size-3" />}
                onClick={() => onLink(x.id, x.version)}
              >
                Link to mise
              </Button>
            )}
          </div>
        ))}
        {data.broken.map((b) => (
          <div
            key={b.version}
            className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-medium">{b.version}</span>
                <Badge tone="red">
                  <Link2Off className="size-3" /> Broken link
                </Badge>
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-neutral-500">
                Original folder is gone: {tildify(b.target)}
              </div>
            </div>
            <Button size="sm" variant="danger" icon={<Trash2 className="size-3" />} onClick={() => onRemoveBroken(b.version)}>
              Remove link
            </Button>
          </div>
        ))}
      </Panel>
      <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
        Linking registers an existing install with mise (<span className="font-mono">mise link</span>). Nothing is downloaded or
        copied, and the original tool keeps working.
      </p>
    </section>
  )
}

