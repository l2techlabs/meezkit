// Disk Explorer: lists folders inside the home folder, measures them on demand,
// and moves things to the Trash. Only paths from the latest listings are
// accepted, and nothing outside the home folder (or the home folder itself).
import { shell } from 'electron'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import type { DiskEntry } from '../shared/types'
import { isInside } from './miseService'
import { HOME, dirSize } from './platform'

/** Paths shown by recent listings → whether they're folders. */
const listed = new Map<string, boolean>()

/** The home folder's real path (on Windows a short name like RUNNER~1 resolves to the long one). */
const realHome = (): Promise<string> => realpath(HOME).catch(() => resolve(HOME))

async function assertInHome(path: string): Promise<string> {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Invalid folder.')
  const real = await realpath(path).catch(() => resolve(path))
  if (!isInside(real, await realHome())) throw new Error('The Disk Explorer only looks inside your home folder.')
  return real
}

export async function listDir(path: string): Promise<DiskEntry[]> {
  const dir = await assertInHome(path)
  const entries = await readdir(dir, { withFileTypes: true })
  if (listed.size > 50_000) listed.clear()
  const result = await Promise.all(
    entries
      // Links would show someone else's space (and could point outside home).
      .filter((e) => (e.isDirectory() || e.isFile()) && !e.isSymbolicLink())
      .map(async (e): Promise<DiskEntry | null> => {
        const p = join(dir, e.name)
        const st = await lstat(p).catch(() => null)
        if (!st) return null
        listed.set(p, e.isDirectory())
        return {
          name: e.name,
          path: p,
          isDir: e.isDirectory(),
          sizeBytes: e.isDirectory() ? null : st.blocks ? st.blocks * 512 : st.size,
          modifiedAt: st.mtime.toISOString()
        }
      })
  )
  return result.filter((e): e is DiskEntry => !!e)
}

export async function sizeOf(path: string): Promise<number> {
  if (listed.get(path) !== true) throw new Error('Unknown folder — reload the list.')
  return dirSize(path)
}

export async function moveToTrash(path: string): Promise<void> {
  if (!listed.has(path)) throw new Error('Unknown item — reload the list.')
  const real = await assertInHome(path)
  if (real === (await realHome()) || real !== path) throw new Error('Refusing to move this to the Trash.')
  const st = await lstat(path).catch(() => null)
  if (!st || st.isSymbolicLink()) throw new Error('That item no longer exists — reload the list.')
  await shell.trashItem(path)
  listed.delete(path)
}
