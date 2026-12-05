import { useMemo, useState, type ReactNode } from 'react'
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  EyeOff,
  FolderOpen,
  HardDrive,
  History,
  Lock,
  RotateCcw,
  ScanSearch,
  Sparkles,
  TriangleAlert,
  X
} from 'lucide-react'
import type { CleanCategory, CleanItem, CleanRecord, DiskSpace } from '@shared/types'
import { api } from '../../store'
import { useConfirm } from '../ConfirmDialog'
import { Badge, Button, SearchInput, Spinner, cn, formatBytes, tildify, REVEAL_LABEL } from '../ui'
import { CATEGORY_META, ItemIcon, Ring, categoriesFor, useCountUp } from './parts'
import { useCleaner } from './store'

const bytes = (n: number): string => (n > 0 ? formatBytes(n) : '0 B')
const sum = (xs: CleanItem[]): number => xs.reduce((s, i) => s + i.sizeBytes, 0)

function timeAgo(iso: string): string {
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days < 1) return 'today'
  if (days < 60) return `${days} days ago`
  if (days < 365) return `${Math.round(days / 30)} months ago`
  return 'over a year ago'
}

export function DevCleaner({ onOpenSettings }: { onOpenSettings: () => void }): ReactNode {
  const { phase } = useCleaner()
  return (
    <div className="h-full overflow-hidden">
      {phase === 'idle' && <Idle onOpenSettings={onOpenSettings} />}
      {phase === 'scanning' && <Scanning />}
      {phase === 'review' && <Review />}
      {(phase === 'cleaning' || phase === 'done') && <Cleaning />}
    </div>
  )
}

// ---------- idle ----------

function DiskBar({ disk }: { disk: DiskSpace }): ReactNode {
  const used = 1 - disk.freeBytes / disk.totalBytes
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-black/8 p-3.5 dark:border-white/8">
      <div className="flex items-center gap-2 text-xs font-medium">
        <HardDrive className="size-3.5 text-neutral-500" /> Disk
        <span className="ml-auto font-normal text-neutral-500 tabular-nums">
          {bytes(disk.freeBytes)} free of {bytes(disk.totalBytes)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
        <div
          className={cn('h-full rounded-full', used > 0.9 ? 'bg-red-500' : used > 0.75 ? 'bg-amber-500' : 'bg-accent')}
          style={{ width: `${Math.round(used * 100)}%` }}
        />
      </div>
    </div>
  )
}

function HistoryCard({ history }: { history: CleanRecord[] }): ReactNode {
  const total = history.reduce((s, r) => s + r.freedBytes, 0)
  const recent = history.slice(-12)
  const max = Math.max(1, ...recent.map((r) => r.freedBytes))
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-black/8 p-3.5 dark:border-white/8">
      <div className="flex items-center gap-2 text-xs font-medium">
        <History className="size-3.5 text-neutral-500" /> Freed so far
        <span className="ml-auto font-normal text-neutral-500 tabular-nums">
          {history.length ? `${bytes(total)} in ${history.length} clean${history.length === 1 ? '' : 's'}` : 'No cleans yet'}
        </span>
      </div>
      <div className="flex h-8 items-end gap-1" aria-hidden={!recent.length}>
        {recent.length ? (
          recent.map((r) => (
            <div
              key={r.at}
              title={`${new Date(r.at).toLocaleDateString()} · ${bytes(r.freedBytes)}`}
              className="min-h-0.5 flex-1 rounded-sm bg-emerald-500/70"
              style={{ height: `${Math.max(6, (r.freedBytes / max) * 100)}%` }}
            />
          ))
        ) : (
          <div className="h-0.5 flex-1 rounded bg-black/8 dark:bg-white/10" />
        )}
      </div>
    </div>
  )
}

function Idle({ onOpenSettings }: { onOpenSettings: () => void }): ReactNode {
  const { scan, ignore, sessionFreed, disk, history } = useCleaner()
  const cats = categoriesFor(api.platform)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 overflow-y-auto p-8">
      <Ring progress={0}>
        <Sparkles className="mb-2 size-9 text-accent dark:text-violet-300" />
        <div className="text-lg font-semibold tracking-tight">Dev Cleaner</div>
        <div className="mt-0.5 max-w-36 text-[11px] leading-snug text-neutral-500">Reclaim gigabytes of developer bloat</div>
      </Ring>
      <div className="flex flex-col items-center gap-2">
        <Button variant="primary" className="h-9 px-6 text-[14px]" icon={<ScanSearch className="size-4" />} onClick={scan}>
          Scan
        </Button>
        <p className="text-[11px] text-neutral-500">
          Nothing is removed until you review it.
          {sessionFreed > 0 && <span className="text-emerald-600 dark:text-emerald-400"> · {bytes(sessionFreed)} freed this session</span>}
        </p>
      </div>
      <div className="grid w-full max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2">
        {disk && disk.totalBytes > 0 && <DiskBar disk={disk} />}
        <HistoryCard history={history} />
      </div>
      <div className="grid w-full max-w-3xl grid-cols-2 gap-2 sm:grid-cols-3">
        {cats.map((c) => {
          const { icon: Icon, label, blurb } = CATEGORY_META[c]
          const skipped = ignore.categories.includes(c)
          return (
            <div
              key={c}
              title={blurb}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-black/8 px-3 py-2 text-xs dark:border-white/8',
                skipped && 'opacity-45'
              )}
            >
              <Icon className="size-3.5 shrink-0 text-neutral-500" />
              <span className="truncate">{label}</span>
              {skipped && <span className="ml-auto text-[10px] text-neutral-500">skipped</span>}
            </div>
          )
        })}
      </div>
      <button onClick={onOpenSettings} className="no-drag text-[11px] text-neutral-500 hover:text-accent hover:underline">
        {ignore.paths.length || ignore.categories.length
          ? `${ignore.paths.length + ignore.categories.length} ignore rule${ignore.paths.length + ignore.categories.length === 1 ? '' : 's'} · Manage in Settings`
          : 'Choose what’s never scanned in Settings'}
      </button>
    </div>
  )
}

// ---------- scanning ----------

function Scanning(): ReactNode {
  const { categories, catState, current, items, cancel } = useCleaner()
  const total = useCountUp(sum(items))
  const done = categories.filter((c) => catState[c]?.status === 'done').length
  return (
    <div className="flex h-full flex-col items-center gap-6 overflow-y-auto p-8 pt-12">
      <Ring progress={null}>
        <div className="text-3xl font-semibold tabular-nums tracking-tight">{bytes(total)}</div>
        <div className="mt-1 text-[11px] text-neutral-500">found so far</div>
      </Ring>
      <div className="w-full max-w-2xl text-center">
        <div className="text-[13px] font-medium">
          Scanning… {done}/{categories.length || '…'}
        </div>
        <div className="mt-1 truncate font-mono text-[11px] text-neutral-500" title={current} dir="rtl">
          {/* rtl keeps the end of long paths visible */}
          <bdi>{current ? tildify(current) : 'Starting…'}</bdi>
        </div>
      </div>
      <div className="grid w-full max-w-2xl grid-cols-1 gap-1.5 sm:grid-cols-2">
        {categories.map((c) => {
          const { icon: Icon, label } = CATEGORY_META[c]
          const st = catState[c]
          const found = sum(items.filter((i) => i.category === c))
          return (
            <div key={c} className="flex items-center gap-2.5 rounded-lg border border-black/8 px-3 py-2 dark:border-white/8">
              <Icon className="size-4 shrink-0 text-neutral-500" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium">{label}</div>
                {st?.note && <div className="truncate text-[10.5px] text-neutral-500">{st.note}</div>}
              </div>
              <span className="font-mono text-[11px] tabular-nums text-neutral-500">{found ? bytes(found) : ''}</span>
              {st?.status === 'done' ? <CircleCheck className="size-4 text-emerald-500" /> : <Spinner className="size-4 text-accent" />}
            </div>
          )
        })}
      </div>
      <Button icon={<X className="size-3.5" />} onClick={cancel}>
        Stop
      </Button>
    </div>
  )
}

// ---------- review ----------

function Checkbox({ state, onChange, label }: { state: boolean | 'mixed'; onChange: () => void; label: string }): ReactNode {
  return (
    <button
      role="checkbox"
      aria-checked={state}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
      className={cn(
        'no-drag flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
        state ? 'border-accent bg-accent text-white' : 'border-black/25 bg-white dark:border-white/25 dark:bg-white/5'
      )}
    >
      {state === true && (
        <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2.5 6.2 5 8.5l4.5-5" />
        </svg>
      )}
      {state === 'mixed' && <span className="h-0.5 w-2 rounded bg-white" />}
    </button>
  )
}

function Review(): ReactNode {
  const { categories, catState, items, selected, toggle, setSelected, clean, scan, ignoreItem } = useCleaner()
  const confirm = useConfirm()
  const byCat = useMemo(() => {
    const m = new Map<CleanCategory, CleanItem[]>()
    for (const c of categories) m.set(c, [])
    for (const i of items) m.get(i.category)?.push(i)
    for (const xs of m.values()) xs.sort((a, b) => b.sizeBytes - a.sizeBytes)
    return m
  }, [categories, items])
  const firstWithItems = categories.find((c) => byCat.get(c)?.length) ?? categories[0]
  const [active, setActive] = useState<CleanCategory | undefined>(firstWithItems)
  const shown = active ?? firstWithItems
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'size' | 'name' | 'age'>('size')
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const xs = ((shown && byCat.get(shown)) || []).filter(
      (i) => !q || [i.name, i.badge, i.path, i.detail].some((f) => f?.toLowerCase().includes(q))
    )
    const age = (i: CleanItem): number => (i.modifiedAt ? new Date(i.modifiedAt).getTime() : Infinity)
    return [...xs].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'age' ? age(a) - age(b) : b.sizeBytes - a.sizeBytes))
  }, [shown, byCat, query, sort])
  const chosen = items.filter((i) => selected.has(i.id))
  const total = useCountUp(sum(items))
  const chosenBytes = useCountUp(sum(chosen))

  const startClean = async (): Promise<void> => {
    const warnings = chosen.filter((i) => i.warning)
    const admin = chosen.some((i) => i.needsAdmin)
    const ok = await confirm({
      title: `Clean ${chosen.length} item${chosen.length === 1 ? '' : 's'} (${bytes(sum(chosen))})?`,
      message: `Selected folders are deleted permanently, and tools run their own cleanup commands.${admin ? ' Some items need your admin password.' : ''}`,
      warning: warnings.length ? warnings.map((i) => `${i.name}: ${i.warning}`).join('\n') : undefined,
      confirmLabel: 'Clean',
      tone: 'danger'
    })
    if (ok) clean()
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4 border-b border-black/8 px-6 py-4 dark:border-white/8">
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold tabular-nums tracking-tight">{bytes(total)} found</div>
          <div className="text-[11px] text-neutral-500">
            {items.length} items · safe items are pre-selected · review anything with <TriangleAlert className="inline size-3 text-amber-500" />
          </div>
        </div>
        <Button icon={<RotateCcw className="size-3.5" />} onClick={scan}>
          Rescan
        </Button>
        <Button variant="primary" className="h-8 px-4" icon={<Sparkles className="size-3.5" />} disabled={!chosen.length} onClick={startClean}>
          Clean {bytes(chosenBytes)}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <nav className="w-60 shrink-0 overflow-y-auto border-r border-black/8 p-2 dark:border-white/8">
          {categories.map((c) => {
            const xs = byCat.get(c) ?? []
            const on = xs.filter((i) => selected.has(i.id))
            const state = !xs.length || !on.length ? false : on.length === xs.length ? true : 'mixed'
            const { icon: Icon, label } = CATEGORY_META[c]
            return (
              <div
                key={c}
                onClick={() => setActive(c)}
                className={cn(
                  'flex cursor-default items-center gap-2.5 rounded-md px-2 py-2',
                  shown === c ? 'bg-accent/10 dark:bg-accent/20' : 'hover:bg-black/4 dark:hover:bg-white/5'
                )}
              >
                <Checkbox
                  state={state}
                  label={`Select all ${label}`}
                  onChange={() => setSelected(xs.map((i) => i.id), state !== true)}
                />
                <Icon className="size-4 shrink-0 text-neutral-500" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium">{label}</div>
                  <div className="truncate text-[10.5px] text-neutral-500">
                    {xs.length ? `${bytes(sum(on))} of ${bytes(sum(xs))}` : (catState[c]?.note ?? 'Nothing found')}
                  </div>
                </div>
              </div>
            )
          })}
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto">
          {shown && (
            <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-black/5 bg-white/90 px-5 py-2 backdrop-blur dark:border-white/5 dark:bg-neutral-900/90">
              <span className="min-w-0 flex-1 truncate text-[11px] text-neutral-500">{CATEGORY_META[shown].blurb}</span>
              <SearchInput value={query} onChange={setQuery} placeholder="Filter…" className="w-44" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                aria-label="Sort by"
                className="no-drag h-7 rounded-md border border-black/10 bg-white px-2 text-xs dark:border-white/10 dark:bg-white/5"
              >
                <option value="size">Largest first</option>
                <option value="name">Name</option>
                <option value="age">Oldest first</option>
              </select>
            </div>
          )}
          {list.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center gap-2 text-xs text-neutral-500">
              <CircleCheck className="size-7 text-emerald-500" />
              {query ? 'No matches.' : (shown && catState[shown]?.note) || 'Nothing to clean here.'}
            </div>
          ) : (
            list.map((item) => (
              <ItemRow key={item.id} item={item} checked={selected.has(item.id)} onToggle={() => toggle(item.id)} onIgnore={() => ignoreItem(item)} />
            ))
          )}
        </div>
      </div>
    </div>
  )
}

function ItemRow({ item, checked, onToggle, onIgnore }: { item: CleanItem; checked: boolean; onToggle: () => void; onIgnore: () => void }): ReactNode {
  return (
    <div
      onClick={onToggle}
      className="group flex cursor-default items-center gap-3 border-b border-black/5 px-5 py-2.5 hover:bg-black/[0.02] dark:border-white/5 dark:hover:bg-white/[0.02]"
    >
      <Checkbox state={checked} label={`Select ${item.name}`} onChange={onToggle} />
      <ItemIcon icon={item.icon} category={item.category} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[12.5px] font-medium">{item.name}</span>
          {item.badge && <Badge tone="neutral">{item.badge}</Badge>}
          {item.needsAdmin && (
            <Badge tone="amber">
              <Lock className="size-2.5" /> admin
            </Badge>
          )}
        </div>
        <div className="truncate text-[11px] text-neutral-500" title={item.detail}>
          {item.modifiedAt && `Changed ${timeAgo(item.modifiedAt)} · `}
          {item.detail}
        </div>
        {item.warning && (
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
            <TriangleAlert className="size-3 shrink-0" /> <span className="truncate">{item.warning}</span>
          </div>
        )}
        {item.path && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              api.revealPath(item.path!)
            }}
            title={REVEAL_LABEL}
            className="no-drag mt-0.5 flex max-w-full items-center gap-1 text-left font-mono text-[10.5px] text-neutral-400 hover:text-accent"
          >
            <FolderOpen className="size-3 shrink-0" />
            <span className="truncate">{tildify(item.path)}</span>
          </button>
        )}
      </div>
      <span className="font-mono text-[12px] tabular-nums">{bytes(item.sizeBytes)}</span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onIgnore()
        }}
        title={item.path ? 'Never scan or clean this folder' : 'Never scan this category'}
        aria-label={`Ignore ${item.name}`}
        className="no-drag rounded p-1 text-neutral-400 opacity-0 group-hover:opacity-100 hover:bg-black/8 hover:text-neutral-700 focus-visible:opacity-100 dark:hover:bg-white/10 dark:hover:text-neutral-200"
      >
        <EyeOff className="size-3.5" />
      </button>
    </div>
  )
}

// ---------- cleaning & done ----------

function Cleaning(): ReactNode {
  const { phase, queue, status, errors, freed, items, summary, settings, backToReview, scan } = useCleaner()
  // Items leave `items` once cleaned, so remember names and sizes from the queue's start.
  const [snapshot] = useState(() => new Map(items.filter((i) => queue.includes(i.id)).map((i) => [i.id, i])))
  const planned = [...snapshot.values()].reduce((s, i) => s + i.sizeBytes, 0)
  const freedShown = useCountUp(freed)
  const finished = phase === 'done'
  const running = queue.find((id) => status[id] === 'running')
  const failed = summary?.failed.length ?? 0
  const doneCount = queue.filter((id) => status[id] === 'done').length

  return (
    <div className="flex h-full flex-col items-center gap-6 overflow-y-auto p-8 pt-12">
      <Ring progress={planned ? Math.min(1, freed / planned) : 0} done={finished && !failed}>
        {finished && !failed ? (
          <CircleCheck className="mb-1 size-8 text-emerald-500" />
        ) : finished ? (
          <CircleAlert className="mb-1 size-8 text-amber-500" />
        ) : null}
        <div className="text-3xl font-semibold tabular-nums tracking-tight">{bytes(freedShown)}</div>
        <div className="mt-1 text-[11px] text-neutral-500">
          {finished ? (summary?.trashed ? 'moved to the Trash' : 'freed') : `of ${bytes(planned)} ${settings.useTrash ? 'cleaned' : 'freed'}`}
        </div>
      </Ring>
      <div className="text-center">
        <div className="text-[13px] font-medium">
          {finished
            ? failed
              ? `Cleaned ${doneCount} of ${queue.length} items`
              : `All clean — ${doneCount} item${doneCount === 1 ? '' : 's'} removed`
            : `Cleaning ${doneCount + 1} of ${queue.length}…`}
        </div>
        {!finished && running && <div className="mt-1 text-[11px] text-neutral-500">{snapshot.get(running)?.name}</div>}
      </div>
      {finished && (
        <div className="flex gap-2">
          <Button variant="primary" onClick={backToReview}>
            Done
          </Button>
          <Button icon={<RotateCcw className="size-3.5" />} onClick={scan}>
            Scan again
          </Button>
        </div>
      )}
      <div className="w-full max-w-2xl overflow-hidden rounded-lg border border-black/8 dark:border-white/8">
        {queue.map((id) => {
          const item = snapshot.get(id)
          const st = status[id]
          return (
            <div key={id} className="flex items-center gap-3 border-b border-black/5 px-4 py-2 last:border-b-0 dark:border-white/5">
              {item && <ItemIcon icon={item.icon} category={item.category} size={22} />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium">{item?.name ?? id}</div>
                {errors[id] && <div className="truncate text-[11px] text-red-500" title={errors[id]}>{errors[id]}</div>}
              </div>
              <span className="font-mono text-[11px] tabular-nums text-neutral-500">{item && bytes(item.sizeBytes)}</span>
              {st === 'done' ? (
                <CircleCheck className="size-4 text-emerald-500" />
              ) : st === 'error' ? (
                <CircleX className="size-4 text-red-500" />
              ) : st === 'running' ? (
                <Spinner className="size-4 text-accent" />
              ) : (
                <span className="size-4 rounded-full border border-black/15 dark:border-white/15" />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
