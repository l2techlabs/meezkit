import { lstat, readdir, readlink, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, isAbsolute, join, resolve } from 'node:path'
import type { WebContents } from 'electron'
import type { LegacyItem } from '../../shared/types'
import { isInside, streamCommand } from '../miseService'
import { HOME, removeAsAdmin } from '../platform'
import { BREW_PREFIXES, MISE_INSTALLS, ROOTS, listDirs, realOrSelf, scanHomebrew, scanRoot, scanScoop } from './sources'

// Scanning for legacy installs, caching the last scan, and removing installs safely.
export async function miseLinkTargets(): Promise<Set<string>> {
  const targets = new Set<string>()
  for (const toolDir of await listDirs(MISE_INSTALLS)) {
    let entries: string[]
    try {
      entries = await readdir(toolDir)
    } catch {
      continue
    }
    for (const name of entries) {
      const p = join(toolDir, name)
      try {
        if ((await lstat(p)).isSymbolicLink()) targets.add(await realOrSelf(resolve(toolDir, await readlink(p))))
      } catch {
        // unreadable entry
      }
    }
  }
  return targets
}

/** Items from the most recent scan — removal and linking only accept these. */
let lastScan = new Map<string, LegacyItem>()

export async function scanLegacy(opts: { sizes?: boolean } = {}): Promise<LegacyItem[]> {
  const sizes = opts.sizes ?? true
  const scanned = (await Promise.all([...ROOTS.map((r) => scanRoot(r, sizes)), scanHomebrew(sizes), scanScoop(sizes)])).flat()

  // Drop entries that are only symlinks into another listed install (e.g. a
  // /Library/Java/JavaVirtualMachines link to Homebrew's openjdk).
  const reals = await Promise.all(scanned.map((i) => realOrSelf(i.path)))
  const isLink = await Promise.all(scanned.map((i) => lstat(i.path).then((s) => s.isSymbolicLink()).catch(() => false)))
  const items = scanned.filter(
    (_, i) => !(isLink[i] && reals.some((r, j) => j !== i && isInside(reals[i], r)))
  )

  const targets = await miseLinkTargets()
  for (const item of items) {
    const real = await realOrSelf(item.path)
    item.linkedInMise = [...targets].some((t) => isInside(t, real))
  }

  lastScan = new Map(items.map((r) => [r.id, r]))
  return items
}

// ---------- removal ----------

export async function removeLegacy(id: string, sender: WebContents): Promise<void> {
  const item = lastScan.get(id)
  if (!item) throw new Error('Unknown item — rescan and try again.')
  if (!isAbsolute(item.path) || item.path.split(/[\\/]/).filter(Boolean).length < 3) throw new Error('Refusing to remove unsafe path.')

  if (item.kind === 'homebrew' || item.kind === 'homebrew-cask') {
    // Let Homebrew remove it so its symlinks and receipts stay consistent.
    const prefix = BREW_PREFIXES.find((p) => isInside(item.path, p))!
    const brew = join(prefix, 'bin/brew')
    if (existsSync(brew)) {
      const name = basename(item.path)
      const flag = item.kind === 'homebrew-cask' ? '--cask' : '--formula'
      const res = await streamCommand(sender, brew, ['uninstall', flag, name], { label: `brew uninstall ${name}` })
      if (!res.ok) throw new Error(`brew uninstall ${name} failed (exit ${res.code}). See the log for details.`)
      forget(id)
      return
    }
  }

  if (item.kind === 'scoop') {
    // Let Scoop remove the app so its shims and `current` junction stay consistent.
    const app = basename(item.path)
    const res = await streamCommand(sender, 'cmd.exe', ['/d', '/c', join(HOME, 'scoop', 'shims', 'scoop.cmd'), 'uninstall', app], {
      label: `scoop uninstall ${app}`
    })
    if (!res.ok) throw new Error(`scoop uninstall ${app} failed (exit ${res.code}). See the log for details.`)
    forget(id)
    return
  }

  if (item.needsAdmin) await removeAsAdmin(item.path)
  else await rm(item.path, { recursive: true, force: true })
  forget(id)
}

function forget(id: string): void {
  lastScan.delete(id)
}
