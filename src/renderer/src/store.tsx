import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { JobEvent, Result } from '@shared/types'
import { friendlyError } from '@shared/errors'

export const api = window.meezkit

export interface Job {
  id: string
  label: string
  command: string
  output: string
  status: 'running' | 'ok' | 'failed'
  code?: number | null
  startedAt: number
}

export interface Toast {
  id: number
  tone: 'success' | 'error' | 'info'
  message: string
  /** The raw error text, when `message` is a friendlier summary of it */
  detail?: string
}

interface AppState {
  jobs: Job[]
  drawerOpen: boolean
  setDrawerOpen: (open: boolean) => void
  clearJobs: () => void
  toasts: Toast[]
  notify: (tone: Toast['tone'], message: string) => void
  dismissToast: (id: number) => void
}

const Ctx = createContext<AppState | null>(null)
const MAX_OUTPUT = 400_000
let toastSeq = 0

export function AppProvider({ children }: { children: ReactNode }): ReactNode {
  const [jobs, setJobs] = useState<Job[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])

  useEffect(
    () =>
      api.onJobEvent((e: JobEvent) => {
        if (e.type === 'start') setDrawerOpen(true)
        setJobs((prev) => {
          if (e.type === 'start') {
            const job: Job = {
              id: e.jobId,
              label: e.label,
              command: e.command,
              output: '',
              status: 'running',
              startedAt: Date.now()
            }
            return [...prev.slice(-19), job]
          }
          return prev.map((j) => {
            if (j.id !== e.jobId) return j
            if (e.type === 'data') {
              const output = (j.output + e.chunk).slice(-MAX_OUTPUT)
              return { ...j, output }
            }
            const output = e.error ? `${j.output}\n${e.error}\n` : j.output
            return { ...j, output, code: e.code, status: e.code === 0 ? 'ok' : 'failed' }
          })
        })
      }),
    []
  )

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const notify = useCallback(
    (tone: Toast['tone'], message: string) => {
      const id = ++toastSeq
      // Errors get a plain-language summary; the original text stays available under "Details".
      const friendly = tone === 'error' ? friendlyError(message) : message
      const detail = friendly !== message ? message : undefined
      setToasts((t) => [...t.slice(-3), { id, tone, message: friendly, detail }])
      setTimeout(() => dismissToast(id), tone === 'error' ? 8000 : 4000)
    },
    [dismissToast]
  )
  const clearJobs = useCallback(() => setJobs((js) => js.filter((j) => j.status === 'running')), [])

  const value = useMemo(
    () => ({ jobs, drawerOpen, setDrawerOpen, clearJobs, toasts, notify, dismissToast }),
    [jobs, drawerOpen, clearJobs, toasts, notify, dismissToast]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp(): AppState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp outside AppProvider')
  return ctx
}

/**
 * Loads a Result-returning API call and tracks loading/error state. It reloads
 * whenever `key` changes (e.g. the selected tool), and `reload()` re-runs it.
 */
export function useResource<T>(
  load: (() => Promise<Result<T>>) | null,
  key: string
): { data: T | undefined; error: string | null; loading: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Always call the latest `load` without making it a dependency (callers pass inline lambdas).
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  const reload = useCallback(async () => {
    const fn = loadRef.current
    if (!fn) return
    setLoading(true)
    const res = await fn()
    if (res.ok) {
      setData(res.data)
      setError(null)
    } else setError(res.error)
    setLoading(false)
  }, [])

  useEffect(() => {
    setData(undefined)
    setError(null)
    let cancelled = false
    const fn = loadRef.current
    if (!fn) return
    setLoading(true)
    fn().then((res) => {
      if (cancelled) return
      if (res.ok) setData(res.data)
      else setError(res.error)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [key])

  return { data, error, loading, reload }
}
