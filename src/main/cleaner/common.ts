// Shared pieces for the Dev Cleaner scanners.
import { execFile } from 'node:child_process'
import { lstat, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { shell, type WebContents } from 'electron'
import type { CleanCategory, CleanItem } from '../../shared/types'
import { childEnv, isInside } from '../miseService'
import { HOME, isMac, isWin } from '../platform'
import { LOCALAPPDATA, APPDATA, idFor } from '../legacy/sources'
import { assertRemovableDir } from './safety'

/** A found item plus how to remove it. `clean` returns the bytes it freed. */
export interface Entry {
  item: CleanItem
  /** Every folder the clean step touches (defaults to item.path); checked against the ignore list */
  paths?: string[]
  clean: (sender: WebContents) => Promise<number>
}

export interface ScanContext {
  /** Reports what is being looked at right now */
  progress(current: string): void
  add(entry: Entry): void
  /** True when the folder is on the ignore list or inside an ignored folder */
  ignored(path: string): boolean
  readonly cancelled: boolean
}

/** Returns an optional note shown when the category is empty or was skipped. */
export type Scanner = (ctx: ScanContext) => Promise<string | void>

export const itemId = (category: CleanCategory, key: string): string => idFor(`${category}:${key}`)

/** An env override only counts when it stays inside the home folder. */
export function envDir(name: string, fallback: string): string {
  const v = process.env[name]
  return v && v !== HOME && isInside(v, HOME) ? v : fallback
}

export const XDG_CACHE = envDir('XDG_CACHE_HOME', join(HOME, '.cache'))
export const XDG_CONFIG = envDir('XDG_CONFIG_HOME', join(HOME, '.config'))
export const XDG_STATE = envDir('XDG_STATE_HOME', join(HOME, '.local', 'state'))
export const LOCAL = isInside(LOCALAPPDATA, HOME) ? LOCALAPPDATA : join(HOME, 'AppData', 'Local')
export const ROAMING = isInside(APPDATA, HOME) ? APPDATA : join(HOME, 'AppData', 'Roaming')
export const pick = <T>(mac: T, linux: T, win: T): T => (isMac ? mac : isWin ? win : linux)

export async function isRealDir(p: string): Promise<boolean> {
  const st = await lstat(p).catch(() => null)
  return !!st && st.isDirectory() && !st.isSymbolicLink()
}

/** Real sub-folders (no symlinks), including hidden ones. */
export async function subdirs(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => join(dir, e.name))
  } catch {
    return []
  }
}

/** Compares version-ish strings by their numbers: "2025.2" > "2024.3", "8.10" > "8.9". */
export function compareVersions(a: string, b: string): number {
  const na = a.match(/\d+/g)?.map(Number) ?? []
  const nb = b.match(/\d+/g)?.map(Number) ?? []
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? -1) - (nb[i] ?? -1)
    if (d) return d
  }
  return 0
}

let useTrash = false
/** Whether removeDir sends folders to the Trash (set before each clean from the user's settings). */
export function setUseTrash(on: boolean): void {
  useTrash = on
}

/** Deletes a folder, or moves it to the Trash / Recycle Bin when the user chose that. */
export async function removeDir(path: string): Promise<void> {
  if (useTrash) await shell.trashItem(path)
  else await rm(path, { recursive: true, force: true })
}

/** An item that is one folder in the home folder, removed by deleting it. */
export function folderEntry(
  category: CleanCategory,
  path: string,
  sizeBytes: number,
  fields: Omit<CleanItem, 'id' | 'category' | 'path' | 'sizeBytes'>,
  roots: string[] = [HOME]
): Entry {
  return {
    item: { id: itemId(category, path), category, path, sizeBytes, ...fields },
    clean: async () => {
      await assertRemovableDir(path, roots)
      await removeDir(path)
      return sizeBytes
    }
  }
}

/** Runs a command to completion with the app's PATH. Rejects with its stderr. */
export async function run(bin: string, args: string[], timeout = 120_000): Promise<string> {
  return (await runBoth(bin, args, timeout)).stdout
}

/** Like run, but also returns stderr (where some tools print their reports). */
export function runBoth(bin: string, args: string[], timeout = 120_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { env: childEnv(), timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).toString().trim().split('\n').slice(-3).join(' ')))
      else resolve({ stdout: stdout.toString(), stderr: stderr.toString() })
    })
  })
}
