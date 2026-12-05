import { lstat } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { isInside } from '../miseService'

/**
 * Last line of defence before a cleanup deletes a folder. The folder must be a
 * real directory (not a symlink or junction), at least 3 levels deep, and
 * strictly inside one of the allowed roots.
 */
export async function assertRemovableDir(path: string, roots: string[]): Promise<void> {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path) throw new Error('Refusing to remove unsafe path.')
  if (path.split(/[\\/]/).filter(Boolean).length < 3) throw new Error('Refusing to remove unsafe path.')
  if (!roots.some((r) => r !== path && isInside(path, r))) throw new Error('Refusing to remove a folder outside the scanned locations.')
  const st = await lstat(path).catch(() => null)
  if (!st) throw new Error('That folder no longer exists — rescan and try again.')
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('Refusing to remove a link or file — rescan and try again.')
}
