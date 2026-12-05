import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { CLEAN_CATEGORIES, type Appearance, type CleanCategory, type CleanRecord, type CleanerSettings, type IgnoreRules } from '../shared/types'

interface AppConfig {
  trackedTools: string[]
  /** Detected tools the user explicitly removed, so auto-detection doesn't re-add them. */
  dismissedTools: string[]
  /** What the Dev Cleaner must never scan or clean */
  ignore?: IgnoreRules
  cleaner?: Partial<CleanerSettings>
  /** When the last full scan ran and what it found (for the tray and the weekly reminder) */
  lastScan?: { at: string; reclaimableBytes: number }
  lastReminderAt?: string
  appearance?: Appearance
}

const DEFAULT_TOOLS = ['python', 'ruby']

const configFile = (): string => join(app.getPath('userData'), 'config.json')
const projectsFile = (): string => join(app.getPath('userData'), 'projects.json')

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  await rename(tmp, file) // atomic replace
}

async function loadConfig(): Promise<AppConfig> {
  const cfg = await readJson<Partial<AppConfig>>(configFile(), {})
  return {
    trackedTools: cfg.trackedTools ?? [...DEFAULT_TOOLS],
    dismissedTools: cfg.dismissedTools ?? [],
    ignore: cfg.ignore,
    cleaner: cfg.cleaner,
    lastScan: cfg.lastScan,
    lastReminderAt: cfg.lastReminderAt,
    appearance: cfg.appearance
  }
}

const uniq = <T>(xs: T[]): T[] => [...new Set(xs)]

export async function getTrackedTools(detected: string[]): Promise<string[]> {
  const cfg = await loadConfig()
  const merged = uniq([...cfg.trackedTools, ...detected.filter((t) => !cfg.dismissedTools.includes(t))])
  if (merged.length !== cfg.trackedTools.length) {
    await writeJson(configFile(), { ...cfg, trackedTools: merged })
  }
  return merged
}

export async function addTrackedTool(tool: string): Promise<string[]> {
  const cfg = await loadConfig()
  const next: AppConfig = {
    ...cfg,
    trackedTools: uniq([...cfg.trackedTools, tool]),
    dismissedTools: cfg.dismissedTools.filter((t) => t !== tool)
  }
  await writeJson(configFile(), next)
  return next.trackedTools
}

export async function removeTrackedTool(tool: string): Promise<string[]> {
  const cfg = await loadConfig()
  const next: AppConfig = {
    ...cfg,
    trackedTools: cfg.trackedTools.filter((t) => t !== tool),
    dismissedTools: uniq([...cfg.dismissedTools, tool])
  }
  await writeJson(configFile(), next)
  return next.trackedTools
}

export async function getProjects(): Promise<string[]> {
  return readJson<string[]>(projectsFile(), [])
}

export async function addProject(path: string): Promise<string[]> {
  const next = uniq([...(await getProjects()), path])
  await writeJson(projectsFile(), next)
  return next
}

export async function removeProject(path: string): Promise<string[]> {
  const next = (await getProjects()).filter((p) => p !== path)
  await writeJson(projectsFile(), next)
  return next
}

/** Keeps only absolute folder paths and known categories, without duplicates. */
export function cleanIgnoreRules(rules: unknown): IgnoreRules {
  const r = (rules && typeof rules === 'object' ? rules : {}) as Partial<Record<keyof IgnoreRules, unknown>>
  const paths = Array.isArray(r.paths) ? r.paths.filter((p): p is string => typeof p === 'string' && isAbsolute(p)).map((p) => resolve(p)) : []
  const categories = Array.isArray(r.categories)
    ? r.categories.filter((c): c is CleanCategory => (CLEAN_CATEGORIES as readonly unknown[]).includes(c))
    : []
  return { paths: uniq(paths), categories: uniq(categories) }
}

export async function getIgnoreRules(): Promise<IgnoreRules> {
  return cleanIgnoreRules((await loadConfig()).ignore)
}

export async function setIgnoreRules(rules: unknown): Promise<IgnoreRules> {
  const ignore = cleanIgnoreRules(rules)
  await writeJson(configFile(), { ...(await loadConfig()), ignore })
  return ignore
}

export const DEFAULT_CLEANER: CleanerSettings = { useTrash: false, staleDays: 30, scanFolders: [], remindWeekly: false }

/** Fills in defaults and drops invalid values. */
export function cleanCleanerSettings(raw: unknown): CleanerSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CleanerSettings, unknown>>
  const days = typeof r.staleDays === 'number' && Number.isFinite(r.staleDays) ? Math.round(r.staleDays) : DEFAULT_CLEANER.staleDays
  return {
    useTrash: typeof r.useTrash === 'boolean' ? r.useTrash : DEFAULT_CLEANER.useTrash,
    staleDays: Math.min(365, Math.max(7, days)),
    scanFolders: Array.isArray(r.scanFolders)
      ? uniq(r.scanFolders.filter((p): p is string => typeof p === 'string' && isAbsolute(p)).map((p) => resolve(p)))
      : [],
    remindWeekly: typeof r.remindWeekly === 'boolean' ? r.remindWeekly : DEFAULT_CLEANER.remindWeekly
  }
}

export async function getCleanerSettings(): Promise<CleanerSettings> {
  return cleanCleanerSettings((await loadConfig()).cleaner)
}

export async function setCleanerSettings(raw: unknown): Promise<CleanerSettings> {
  const cleaner = cleanCleanerSettings(raw)
  await writeJson(configFile(), { ...(await loadConfig()), cleaner })
  return cleaner
}

export async function getLastScan(): Promise<AppConfig['lastScan']> {
  return (await loadConfig()).lastScan
}

export async function setLastScan(reclaimableBytes: number): Promise<void> {
  await writeJson(configFile(), { ...(await loadConfig()), lastScan: { at: new Date().toISOString(), reclaimableBytes } })
}

export async function getLastReminder(): Promise<string | undefined> {
  return (await loadConfig()).lastReminderAt
}

export async function setLastReminder(): Promise<void> {
  await writeJson(configFile(), { ...(await loadConfig()), lastReminderAt: new Date().toISOString() })
}

const historyFile = (): string => join(app.getPath('userData'), 'cleaning-history.json')

export async function getHistory(): Promise<CleanRecord[]> {
  const xs = await readJson<unknown>(historyFile(), [])
  return Array.isArray(xs) ? (xs as CleanRecord[]).filter((r) => typeof r?.at === 'string' && typeof r?.freedBytes === 'number') : []
}

export async function addHistory(record: CleanRecord): Promise<void> {
  await writeJson(historyFile(), [...(await getHistory()), record].slice(-200))
}

const APPEARANCES: Appearance[] = ['system', 'light', 'dark']

export async function getAppearance(): Promise<Appearance> {
  const a = (await loadConfig()).appearance
  return a && APPEARANCES.includes(a) ? a : 'system'
}

export async function setAppearance(mode: unknown): Promise<Appearance> {
  if (!APPEARANCES.includes(mode as Appearance)) throw new Error('Unknown appearance.')
  await writeJson(configFile(), { ...(await loadConfig()), appearance: mode as Appearance })
  return mode as Appearance
}
