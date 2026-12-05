// Runs the Dev Cleaner: scans every category in parallel while streaming what
// it finds, then cleans only items from that scan, one at a time.
import type { WebContents } from 'electron'
import {
  CLEAN_CATEGORIES,
  type CleanCategory,
  type CleanEvent,
  type CleanItem,
  type CleanerSettings,
  type CleanSummary,
  type IgnoreRules,
  type ScanEvent
} from '../../shared/types'
import { isInside } from '../miseService'
import { isMac } from '../platform'
import { setUseTrash, type Entry, type ScanContext, type Scanner } from './common'
import { scanCaches } from './caches'
import { scanArtifacts } from './artifacts'
import { scanXcode } from './xcode'
import { scanAndroid } from './android'
import { scanDocker } from './docker'
import { scanIde } from './ide'
import { scanLegacyRuntimes } from './legacy'
import { scanMise } from './mise'
import { scanDownloads } from './downloads'
import { scanInstallers } from './installers'
import { scanLogs } from './logs'

/** Categories that exist on this OS. */
export const PLATFORM_CATEGORIES: CleanCategory[] = CLEAN_CATEGORIES.filter((c) => c !== 'xcode' || isMac)

export function defaultScanners(projects: string[], settings: CleanerSettings): Record<CleanCategory, Scanner> {
  return {
    caches: scanCaches,
    artifacts: (ctx) => scanArtifacts(ctx, [...projects, ...settings.scanFolders], { staleDays: settings.staleDays }),
    mise: scanMise,
    downloads: scanDownloads,
    installers: scanInstallers,
    logs: scanLogs,
    xcode: scanXcode,
    android: scanAndroid,
    docker: scanDocker,
    ide: scanIde,
    legacy: scanLegacyRuntimes
  }
}

/** The folder is ignored, or it contains an ignored folder (deleting it would delete that too). */
export function touchesIgnored(path: string, rules: IgnoreRules): boolean {
  return rules.paths.some((r) => isInside(path, r) || isInside(r, path))
}

const entryPaths = (e: Entry): string[] => e.paths ?? (e.item.path ? [e.item.path] : [])

let scan: { cancelled: boolean } | null = null
let cleaning = false
/** Items from the most recent scan — cleaning only accepts these. */
let entries = new Map<string, Entry>()

export function cancelScan(): void {
  if (scan) scan.cancelled = true
}

export async function runScan(
  send: (e: ScanEvent) => void,
  rules: IgnoreRules,
  scanners: Record<CleanCategory, Scanner>,
  categories: CleanCategory[] = PLATFORM_CATEGORIES
): Promise<CleanItem[]> {
  if (scan || cleaning) throw new Error('The cleaner is busy — wait for it to finish.')
  const run = { cancelled: false }
  scan = run
  const cats = categories.filter((c) => !rules.categories.includes(c))
  const found = new Map<string, Entry>()

  // Progress and items are batched so a fast walk doesn't flood the renderer.
  let items: CleanItem[] = []
  const progress = new Map<CleanCategory, string>()
  const flush = (): void => {
    for (const [category, current] of progress) send({ type: 'progress', category, current })
    progress.clear()
    if (items.length) send({ type: 'items', items })
    items = []
  }
  const timer = setInterval(flush, 100)

  send({ type: 'start', categories: cats })
  try {
    await Promise.all(
      cats.map(async (category) => {
        const ctx: ScanContext = {
          progress: (current) => progress.set(category, current),
          add: (entry) => {
            if (run.cancelled || entry.item.sizeBytes <= 0 || found.has(entry.item.id)) return
            if (entryPaths(entry).some((p) => touchesIgnored(p, rules))) return
            found.set(entry.item.id, entry)
            items.push(entry.item)
          },
          ignored: (p) => rules.paths.some((r) => isInside(p, r)),
          get cancelled() {
            return run.cancelled
          }
        }
        let note: string | undefined
        try {
          note = (await scanners[category](ctx)) || undefined
        } catch (e) {
          note = `Couldn’t finish: ${(e as Error).message}`
        }
        progress.delete(category)
        flush()
        send({ type: 'category-done', category, note })
      })
    )
  } finally {
    clearInterval(timer)
    flush()
    scan = null
  }
  entries = found
  send({ type: 'done', cancelled: run.cancelled })
  return [...found.values()].map((e) => e.item)
}

export async function runClean(
  ids: unknown,
  sender: WebContents,
  send: (e: CleanEvent) => void,
  rules: IgnoreRules,
  useTrash = false
): Promise<CleanSummary> {
  if (!Array.isArray(ids) || ids.length > 10_000 || ids.some((i) => typeof i !== 'string')) throw new Error('Invalid selection.')
  if (scan || cleaning) throw new Error('The cleaner is busy — wait for it to finish.')
  cleaning = true
  setUseTrash(useTrash)
  const summary: CleanSummary = { freedBytes: 0, cleaned: [], failed: [], trashed: useTrash }
  try {
    for (const id of new Set(ids as string[])) {
      const entry = entries.get(id)
      send({ type: 'item-start', id })
      try {
        if (!entry) throw new Error('Not in the latest scan — rescan and try again.')
        if (rules.categories.includes(entry.item.category) || entryPaths(entry).some((p) => touchesIgnored(p, rules))) {
          throw new Error('This item is on your ignore list.')
        }
        const freedBytes = await entry.clean(sender)
        entries.delete(id)
        summary.freedBytes += freedBytes
        summary.cleaned.push(id)
        send({ type: 'item-done', id, freedBytes })
      } catch (e) {
        const error = (e as Error).message
        summary.failed.push({ id, error })
        send({ type: 'item-error', id, error })
      }
    }
  } finally {
    cleaning = false
  }
  return summary
}
