// Installer files left in Downloads and Desktop (.dmg, .pkg, .xip, .msi, .deb…).
// They're the user's own files, so they always go to the Trash, never deleted.
import { shell } from 'electron'
import { lstat, readdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { HOME, isMac, isWin } from '../platform'
import { isInside } from '../miseService'
import { itemId, type Scanner } from './common'

const EXTS: Record<string, { label: string; recommended: boolean }> = isMac
  ? {
      '.dmg': { label: 'Disk image', recommended: true },
      '.pkg': { label: 'Installer package', recommended: true },
      '.mpkg': { label: 'Installer package', recommended: true },
      '.xip': { label: 'Xcode archive', recommended: true },
      '.iso': { label: 'Disc image', recommended: false }
    }
  : isWin
    ? {
        '.msi': { label: 'Windows installer', recommended: true },
        '.msix': { label: 'Windows installer', recommended: true },
        '.iso': { label: 'Disc image', recommended: false }
      }
    : {
        '.deb': { label: 'Debian package', recommended: true },
        '.rpm': { label: 'RPM package', recommended: true },
        '.appimage': { label: 'AppImage', recommended: false },
        '.iso': { label: 'Disc image', recommended: false }
      }

/** .zip and .exe files only count when their name says they install something. */
const NAMED = /(setup|install|installer|xcode)/i

/** Is this file name an installer? Returns how to label it, or null. */
export function installerKind(name: string): { label: string; recommended: boolean } | null {
  const ext = extname(name).toLowerCase()
  if (EXTS[ext]) return EXTS[ext]
  if (ext === '.zip' && NAMED.test(name)) return { label: 'Installer archive', recommended: false }
  if (isWin && ext === '.exe' && NAMED.test(name)) return { label: 'Windows installer', recommended: true }
  return null
}

const MIN_BYTES = 1024 * 1024

export const scanInstallers: Scanner = async (ctx) => {
  const roots = [join(HOME, 'Downloads'), join(HOME, 'Desktop')]
  for (const root of roots) {
    if (ctx.cancelled || ctx.ignored(root)) continue
    ctx.progress(root)
    // The folder itself and one level of sub-folders (e.g. Downloads/Xcode).
    const dirs = [root]
    try {
      for (const e of await readdir(root, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.')) dirs.push(join(root, e.name))
    } catch {
      continue
    }
    for (const dir of dirs) {
      let entries: import('node:fs').Dirent[]
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of entries) {
        const kind = e.isFile() ? installerKind(e.name) : null
        if (!kind) continue
        const path = join(dir, e.name)
        const st = await lstat(path).catch(() => null)
        if (!st || !st.isFile() || st.size < MIN_BYTES) continue
        ctx.add({
          item: {
            id: itemId('installers', path),
            category: 'installers',
            name: e.name,
            badge: kind.label,
            icon: 'installer',
            path,
            sizeBytes: st.blocks ? st.blocks * 512 : st.size,
            modifiedAt: st.mtime.toISOString(),
            detail: 'Downloaded installer. Moved to the Trash, so you can put it back.',
            recommended: kind.recommended
          },
          clean: async () => {
            const now = await lstat(path).catch(() => null)
            if (!now || !now.isFile() || now.ino !== st.ino || !roots.some((r) => isInside(path, r))) {
              throw new Error('That file changed since the scan — rescan and try again.')
            }
            await shell.trashItem(path)
            return st.blocks ? st.blocks * 512 : st.size
          }
        })
      }
    }
  }
}
