import { type ReactNode } from 'react'
import { FolderOpen, Globe, Link2, Trash2, Unlink } from 'lucide-react'
import type { InstalledVersion } from '@shared/types'
import { api } from '../../store'
import { Badge, Button, Spinner, tildify, REVEAL_LABEL } from '../ui'
import type { Action } from './types'

export function InstalledRow({
  v,
  busy,
  cycleBadge,
  onDetails,
  onGlobal,
  onUninstall
}: {
  v: InstalledVersion
  busy?: Action
  cycleBadge?: ReactNode
  onDetails: () => void
  onGlobal: () => void
  onUninstall: () => void
}): ReactNode {
  return (
    <div className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <button
            onClick={onDetails}
            title="Details and release notes"
            className="font-mono text-[13px] font-medium hover:text-accent hover:underline dark:hover:text-violet-300"
          >
            {v.version}
          </button>
          {v.isGlobal && (
            <Badge tone="accent">
              <Globe className="size-3" /> Global
            </Badge>
          )}
          {v.active && !v.isGlobal && <Badge tone="blue">Active</Badge>}
          {cycleBadge}
          {v.linkedTo && (
            <span title={`mise links this version to ${v.linkedTo}`}>
              <Badge tone="neutral">
                <Link2 className="size-3" /> Linked
              </Badge>
            </span>
          )}
          {busy && (
            <Badge tone="amber">
              <Spinner className="size-3" /> {busy === 'uninstall' ? 'Removing' : 'Working'}
            </Badge>
          )}
        </div>
        <button
          onClick={() => (v.linkedTo || v.installPath) && api.revealPath(v.linkedTo ?? v.installPath)}
          title={REVEAL_LABEL}
          className="mt-0.5 flex max-w-full items-center gap-1 truncate text-[11px] text-neutral-500 hover:text-accent"
        >
          <FolderOpen className="size-3 shrink-0" />
          <span className="truncate font-mono">{tildify(v.linkedTo ?? v.installPath)}</span>
        </button>
      </div>
      <Button
        size="sm"
        disabled={v.isGlobal || !!busy}
        loading={busy === 'global'}
        icon={<Globe className="size-3" />}
        onClick={onGlobal}
      >
        Set Global
      </Button>
      <Button
        size="sm"
        variant="danger"
        disabled={!!busy}
        loading={busy === 'uninstall'}
        icon={v.linkedTo ? <Unlink className="size-3" /> : <Trash2 className="size-3" />}
        onClick={onUninstall}
      >
        {v.linkedTo ? 'Unlink' : 'Uninstall'}
      </Button>
    </div>
  )
}

