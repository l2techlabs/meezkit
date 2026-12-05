// Dev Cleaner state. Lives above the pages, so a scan or clean keeps going
// (and keeps its results) while you look at Runtimes or Projects.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CleanCategory, CleanItem, CleanRecord, CleanSummary, CleanerSettings, DiskSpace, IgnoreRules } from '@shared/types'
import { api, useApp } from '../../store'

export type Phase = 'idle' | 'scanning' | 'review' | 'cleaning' | 'done'
export interface CategoryState {
  status: 'scanning' | 'done'
  current?: string
  note?: string
}
export type ItemStatus = 'pending' | 'running' | 'done' | 'error'

interface CleanerState {
  phase: Phase
  categories: CleanCategory[]
  catState: Partial<Record<CleanCategory, CategoryState>>
  /** The most recent folder or step any category reported */
  current: string
  items: CleanItem[]
  selected: Set<string>
  /** Items in the running or last clean, in order */
  queue: string[]
  status: Record<string, ItemStatus>
  errors: Record<string, string>
  freed: number
  summary: CleanSummary | null
  sessionFreed: number
  ignore: IgnoreRules
  settings: CleanerSettings
  history: CleanRecord[]
  disk: DiskSpace | null
  scan: () => Promise<void>
  cancel: () => void
  toggle: (id: string) => void
  setSelected: (ids: string[], on: boolean) => void
  clean: () => Promise<void>
  backToReview: () => void
  ignoreItem: (item: CleanItem) => Promise<void>
  saveIgnore: (rules: IgnoreRules) => Promise<void>
  saveSettings: (settings: CleanerSettings) => Promise<void>
}

const Ctx = createContext<CleanerState | null>(null)
const EMPTY_RULES: IgnoreRules = { paths: [], categories: [] }
const DEFAULT_SETTINGS: CleanerSettings = { useTrash: false, staleDays: 30, scanFolders: [], remindWeekly: false }

export function CleanerProvider({ children }: { children: ReactNode }): ReactNode {
  const { notify } = useApp()
  const [phase, setPhase] = useState<Phase>('idle')
  const [categories, setCategories] = useState<CleanCategory[]>([])
  const [catState, setCatState] = useState<Partial<Record<CleanCategory, CategoryState>>>({})
  const [current, setCurrent] = useState('')
  const [items, setItems] = useState<CleanItem[]>([])
  const [selected, setSelectedSet] = useState<Set<string>>(new Set())
  const [queue, setQueue] = useState<string[]>([])
  const [status, setStatus] = useState<Record<string, ItemStatus>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [freed, setFreed] = useState(0)
  const [summary, setSummary] = useState<CleanSummary | null>(null)
  const [sessionFreed, setSessionFreed] = useState(0)
  const [ignore, setIgnore] = useState<IgnoreRules>(EMPTY_RULES)
  const [settings, setSettings] = useState<CleanerSettings>(DEFAULT_SETTINGS)
  const [history, setHistory] = useState<CleanRecord[]>([])
  const [disk, setDisk] = useState<DiskSpace | null>(null)
  const refreshStats = useCallback(() => {
    api.cleanerHistory().then((res) => res.ok && setHistory(res.data))
    api.diskSpace().then((res) => res.ok && setDisk(res.data))
  }, [])
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  })

  useEffect(() => {
    api.ignoreGet().then((res) => res.ok && setIgnore(res.data))
    api.cleanerSettingsGet().then((res) => res.ok && setSettings(res.data))
    refreshStats()
    const offScan = api.onScanEvent((e) => {
      if (e.type === 'start') {
        setCategories(e.categories)
        setCatState(Object.fromEntries(e.categories.map((c) => [c, { status: 'scanning' }])))
      } else if (e.type === 'progress') {
        setCurrent(e.current)
        setCatState((s) => ({ ...s, [e.category]: { ...s[e.category], status: 'scanning', current: e.current } }))
      } else if (e.type === 'items') {
        setItems((xs) => [...xs, ...e.items])
        setSelectedSet((sel) => {
          const next = new Set(sel)
          for (const i of e.items) if (i.recommended) next.add(i.id)
          return next
        })
      } else if (e.type === 'category-done') {
        setCatState((s) => ({ ...s, [e.category]: { status: 'done', note: e.note } }))
      }
    })
    const offClean = api.onCleanEvent((e) => {
      if (e.type === 'item-start') setStatus((s) => ({ ...s, [e.id]: 'running' }))
      else if (e.type === 'item-done') {
        setStatus((s) => ({ ...s, [e.id]: 'done' }))
        setFreed((f) => f + e.freedBytes)
      } else {
        setStatus((s) => ({ ...s, [e.id]: 'error' }))
        setErrors((x) => ({ ...x, [e.id]: e.error }))
      }
    })
    return () => {
      offScan()
      offClean()
    }
  }, [refreshStats])

  const scan = useCallback(async () => {
    setPhase('scanning')
    setItems([])
    setSelectedSet(new Set())
    setCatState({})
    setCurrent('')
    setSummary(null)
    const res = await api.cleanerScan()
    if (!res.ok) {
      notify('error', res.error)
      setPhase(itemsRef.current.length ? 'review' : 'idle')
      return
    }
    setPhase('review')
    refreshStats()
  }, [notify, refreshStats])

  const cancel = useCallback(() => void api.cleanerCancel(), [])

  const toggle = useCallback(
    (id: string) =>
      setSelectedSet((sel) => {
        const next = new Set(sel)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      }),
    []
  )
  const setSelected = useCallback(
    (ids: string[], on: boolean) =>
      setSelectedSet((sel) => {
        const next = new Set(sel)
        for (const id of ids) if (on) next.add(id)
        else next.delete(id)
        return next
      }),
    []
  )

  const clean = useCallback(async () => {
    const ids = itemsRef.current.filter((i) => selected.has(i.id)).map((i) => i.id)
    if (!ids.length) return
    setQueue(ids)
    setStatus(Object.fromEntries(ids.map((id) => [id, 'pending'])))
    setErrors({})
    setFreed(0)
    setPhase('cleaning')
    const res = await api.cleanerClean(ids)
    if (!res.ok) {
      notify('error', res.error)
      setPhase('review')
      return
    }
    const done = new Set(res.data.cleaned)
    setItems((xs) => xs.filter((i) => !done.has(i.id)))
    setSelectedSet((sel) => new Set([...sel].filter((id) => !done.has(id))))
    setSessionFreed((f) => f + res.data.freedBytes)
    setSummary(res.data)
    setPhase('done')
    refreshStats()
  }, [selected, notify, refreshStats])

  const backToReview = useCallback(() => setPhase(itemsRef.current.length ? 'review' : 'idle'), [])

  const saveIgnore = useCallback(
    async (rules: IgnoreRules) => {
      const res = await api.ignoreSet(rules)
      if (!res.ok) return notify('error', res.error)
      setIgnore(res.data)
      // Drop results the new rules cover.
      const hidden = (i: CleanItem): boolean =>
        res.data.categories.includes(i.category) ||
        (!!i.path && res.data.paths.some((p) => i.path === p || i.path!.startsWith(p + '/') || i.path!.startsWith(p + '\\')))
      setItems((xs) => xs.filter((i) => !hidden(i)))
    },
    [notify]
  )

  const saveSettings = useCallback(
    async (next: CleanerSettings) => {
      const res = await api.cleanerSettingsSet(next)
      if (!res.ok) return notify('error', res.error)
      setSettings(res.data)
    },
    [notify]
  )

  const ignoreItem = useCallback(
    async (item: CleanItem) => {
      await saveIgnore(
        item.path
          ? { ...ignore, paths: [...ignore.paths, item.path] }
          : { ...ignore, categories: [...ignore.categories, item.category] }
      )
      notify('info', item.path ? `${item.name} won’t be scanned or cleaned again.` : 'That category won’t be scanned again.')
    },
    [ignore, saveIgnore, notify]
  )

  const value = useMemo(
    () => ({
      phase,
      categories,
      catState,
      current,
      items,
      selected,
      queue,
      status,
      errors,
      freed,
      summary,
      sessionFreed,
      ignore,
      settings,
      history,
      disk,
      scan,
      cancel,
      toggle,
      setSelected,
      clean,
      backToReview,
      ignoreItem,
      saveIgnore,
      saveSettings
    }),
    // prettier-ignore
    [phase, categories, catState, current, items, selected, queue, status, errors, freed, summary, sessionFreed, ignore, settings, history, disk, scan, cancel, toggle, setSelected, clean, backToReview, ignoreItem, saveIgnore, saveSettings]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCleaner(): CleanerState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useCleaner outside CleanerProvider')
  return ctx
}
