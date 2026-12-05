// "What's using my disk?" — the home folder's contents by size, with drill-down.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, File, Folder, FolderOpen, RotateCcw, Trash2 } from 'lucide-react'
import type { DiskEntry } from '@shared/types'
import { api, useApp } from '../store'
import { useConfirm } from './ConfirmDialog'
import { Button, Spinner, cn, formatBytes, tildify, REVEAL_LABEL } from './ui'

const bytes = (n: number): string => (n > 0 ? formatBytes(n) : '0 B')
const sep = api.platform === 'win32' ? '\\' : '/'

export function DiskExplorer(): ReactNode {
  const { notify } = useApp()
  const confirm = useConfirm()
  const [cwd, setCwd] = useState(api.homeDir)
  const [entries, setEntries] = useState<DiskEntry[] | null>(null)
  const [sizes, setSizes] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const generation = useRef(0)

  // List the folder, then measure sub-folders a few at a time so sizes fill in live.
  useEffect(() => {
    const gen = ++generation.current
    setEntries(null)
    setSizes({})
    setError(null)
    api.diskList(cwd).then(async (res) => {
      if (gen !== generation.current) return
      if (!res.ok) return setError(res.error)
      setEntries(res.data)
      const queue = res.data.filter((e) => e.isDir).map((e) => e.path)
      const worker = async (): Promise<void> => {
        for (let p = queue.shift(); p && gen === generation.current; p = queue.shift()) {
          const r = await api.diskSize(p)
          if (gen === generation.current) setSizes((s) => ({ ...s, [p!]: r.ok ? r.data : 0 }))
        }
      }
      await Promise.all([worker(), worker(), worker()])
    })
  }, [cwd, reload])

  const rows = useMemo(
    () =>
      (entries ?? [])
        .map((e) => ({ ...e, size: e.sizeBytes ?? sizes[e.path] ?? null }))
        .sort((a, b) => (b.size ?? -1) - (a.size ?? -1) || a.name.localeCompare(b.name)),
    [entries, sizes]
  )
  const measured = rows.filter((r) => r.size !== null)
  const total = measured.reduce((s, r) => s + (r.size ?? 0), 0)
  const max = Math.max(1, ...measured.map((r) => r.size ?? 0))
  const pending = rows.length - measured.length

  const atHome = cwd === api.homeDir
  const up = (): void => setCwd(cwd.slice(0, cwd.lastIndexOf(sep)) || sep)
  const crumbs = tildify(cwd).split(/[\\/]/).filter(Boolean)

  const trash = async (e: DiskEntry & { size: number | null }): Promise<void> => {
    const ok = await confirm({
      title: `Move “${e.name}” to the ${api.platform === 'win32' ? 'Recycle Bin' : 'Trash'}?`,
      message: `${e.size !== null ? `${bytes(e.size)}. ` : ''}You can put it back until you empty it.`,
      detail: e.path,
      confirmLabel: 'Move to Trash',
      tone: 'danger'
    })
    if (!ok) return
    const res = await api.diskTrash(e.path)
    if (!res.ok) return notify('error', res.error)
    notify('success', `Moved ${e.name} to the Trash`)
    setEntries((xs) => xs?.filter((x) => x.path !== e.path) ?? null)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-black/8 px-5 py-3 dark:border-white/8">
        <Button size="sm" icon={<ChevronLeft className="size-3.5" />} disabled={atHome} onClick={up}>
          Up
        </Button>
        <nav aria-label="Folder path" className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-[12.5px]">
          {crumbs.map((c, i) => {
            const isLast = i === crumbs.length - 1
            const target = api.homeDir + crumbs.slice(1, i + 1).map((x) => sep + x).join('')
            return (
              <span key={i} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight className="size-3 shrink-0 text-neutral-400" />}
                <button
                  onClick={() => setCwd(target)}
                  disabled={isLast}
                  className={cn('no-drag truncate rounded px-1', isLast ? 'font-semibold' : 'text-neutral-500 hover:text-accent')}
                >
                  {c}
                </button>
              </span>
            )
          })}
        </nav>
        <span className="text-xs text-neutral-500 tabular-nums">
          {bytes(total)}
          {pending > 0 && <> · measuring {pending}…</>}
        </span>
        <Button size="sm" icon={<RotateCcw className="size-3" />} onClick={() => setReload((r) => r + 1)}>
          Refresh
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div className="p-6 text-xs text-red-500">{error}</div>
        ) : entries === null ? (
          <div className="flex h-40 items-center justify-center gap-2 text-xs text-neutral-500">
            <Spinner /> Reading folder…
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-xs text-neutral-500">This folder is empty.</div>
        ) : (
          rows.map((e) => (
            <div
              key={e.path}
              onDoubleClick={() => e.isDir && setCwd(e.path)}
              className="group flex items-center gap-3 border-b border-black/5 px-5 py-2 hover:bg-black/[0.02] dark:border-white/5 dark:hover:bg-white/[0.02]"
            >
              {e.isDir ? <Folder className="size-4 shrink-0 text-accent dark:text-violet-300" /> : <File className="size-4 shrink-0 text-neutral-400" />}
              <button
                onClick={() => e.isDir && setCwd(e.path)}
                disabled={!e.isDir}
                className={cn('no-drag w-64 shrink-0 truncate text-left text-[12.5px]', e.isDir ? 'hover:text-accent' : 'cursor-default')}
                title={e.name}
              >
                {e.name}
              </button>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/5 dark:bg-white/8">
                {e.size !== null ? (
                  <div className="h-full rounded-full bg-accent/70 transition-[width] duration-500" style={{ width: `${Math.max(0.5, (e.size / max) * 100)}%` }} />
                ) : (
                  <div className="h-full w-1/4 rounded-full bg-black/10 motion-safe:animate-pulse dark:bg-white/10" />
                )}
              </div>
              <span className="w-20 text-right font-mono text-[12px] tabular-nums">{e.size !== null ? bytes(e.size) : ''}</span>
              <div className="flex w-14 justify-end gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <button
                  onClick={() => api.revealPath(e.path)}
                  title={REVEAL_LABEL}
                  aria-label={`${REVEAL_LABEL}: ${e.name}`}
                  className="no-drag rounded p-1 text-neutral-400 hover:bg-black/8 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
                >
                  <FolderOpen className="size-3.5" />
                </button>
                <button
                  onClick={() => trash(e)}
                  title="Move to Trash"
                  aria-label={`Move ${e.name} to the Trash`}
                  className="no-drag rounded p-1 text-neutral-400 hover:bg-red-500/10 hover:text-red-600"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
