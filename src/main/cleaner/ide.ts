// IDE caches: JetBrains IDEs and Android Studio (caches of old versions are
// left behind on every upgrade), and VS Code-based editors.
import { basename, dirname, join } from 'node:path'
import { HOME, dirSize } from '../platform'
import { LOCAL, ROAMING, XDG_CACHE, XDG_CONFIG, compareVersions, folderEntry, isRealDir, itemId, pick, removeDir, subdirs, type Scanner } from './common'
import { assertRemovableDir } from './safety'

/** "IntelliJIdea2025.2" → { product: "IntelliJIdea", version: "2025.2" } */
export function jetbrainsFolder(name: string): { product: string; version: string } | null {
  const m = /^([A-Za-z][A-Za-z-]*?)(\d{4}\.\d+)$/.exec(name)
  return m ? { product: m[1], version: m[2] } : null
}

const PRODUCT_NAMES: Record<string, string> = {
  IntelliJIdea: 'IntelliJ IDEA',
  IdeaIC: 'IntelliJ IDEA CE',
  AndroidStudio: 'Android Studio',
  PyCharm: 'PyCharm',
  PyCharmCE: 'PyCharm CE',
  WebStorm: 'WebStorm',
  GoLand: 'GoLand',
  CLion: 'CLion',
  RustRover: 'RustRover',
  Rider: 'Rider',
  PhpStorm: 'PhpStorm',
  RubyMine: 'RubyMine',
  DataGrip: 'DataGrip',
  Fleet: 'Fleet'
}

const VSCODE_APPS = [
  { dir: 'Code', name: 'VS Code', icon: 'vscode' },
  { dir: 'Code - Insiders', name: 'VS Code Insiders', icon: 'vscode' },
  { dir: 'Cursor', name: 'Cursor', icon: 'cursor' },
  { dir: 'VSCodium', name: 'VSCodium', icon: 'vscodium' },
  { dir: 'Windsurf', name: 'Windsurf', icon: 'windsurf' }
]
/** Sub-folders of a VS Code-style profile that only hold caches and logs. */
const VSCODE_CACHES = ['Cache', 'CachedData', 'CachedExtensionVSIXs', 'CachedProfilesData', 'Code Cache', 'GPUCache', 'logs']

export const scanIde: Scanner = async (ctx) => {
  // JetBrains & Android Studio: the newest version of each product stays unselected.
  const bases = pick(
    [join(HOME, 'Library', 'Caches', 'JetBrains'), join(HOME, 'Library', 'Caches', 'Google')],
    [join(XDG_CACHE, 'JetBrains'), join(XDG_CACHE, 'Google')],
    [join(LOCAL, 'JetBrains'), join(LOCAL, 'Google')]
  )
  const folders = (await Promise.all(bases.map(subdirs))).flat().flatMap((path) => {
    const parsed = jetbrainsFolder(basename(path))
    return parsed && (basename(dirname(path)) !== 'Google' || parsed.product === 'AndroidStudio') ? [{ path, ...parsed }] : []
  })
  const newest = new Map<string, string>()
  for (const f of folders) if (compareVersions(f.version, newest.get(f.product) ?? '') > 0) newest.set(f.product, f.version)
  for (const f of folders) {
    if (ctx.cancelled) return
    ctx.progress(f.path)
    const label = `${PRODUCT_NAMES[f.product] ?? f.product} ${f.version}`
    const current = newest.get(f.product) === f.version
    ctx.add(
      folderEntry('ide', f.path, await dirSize(f.path), {
        name: label,
        badge: current ? 'current' : 'old version',
        icon: f.product === 'AndroidStudio' ? 'androidstudio' : 'jetbrains',
        detail: current
          ? 'Caches and indexes of the version you use. Rebuilt on next start, which takes a while.'
          : 'Left behind by a version you’ve since upgraded from.',
        recommended: !current
      })
    )
  }
  for (const logs of pick([join(HOME, 'Library', 'Logs', 'JetBrains'), join(HOME, 'Library', 'Logs', 'Google')], [], [])) {
    if (ctx.cancelled || !(await isRealDir(logs))) continue
    ctx.progress(logs)
    ctx.add(
      folderEntry('ide', logs, await dirSize(logs), {
        name: logs.endsWith('Google') ? 'Android Studio logs' : 'JetBrains logs',
        icon: logs.endsWith('Google') ? 'androidstudio' : 'jetbrains',
        detail: 'Log files from every IDE version.',
        recommended: true
      })
    )
  }

  // VS Code and friends: one item per editor, covering its cache folders.
  for (const app of VSCODE_APPS) {
    const base = join(pick(join(HOME, 'Library', 'Application Support'), XDG_CONFIG, ROAMING), app.dir)
    if (ctx.cancelled || !(await isRealDir(base))) continue
    ctx.progress(base)
    const dirs = (await Promise.all(VSCODE_CACHES.map(async (d) => ((await isRealDir(join(base, d))) ? join(base, d) : null)))).filter(
      (d): d is string => !!d
    )
    if (!dirs.length) continue
    const sizes = await Promise.all(dirs.map((d) => dirSize(d)))
    const sizeBytes = sizes.reduce((a, b) => a + b, 0)
    ctx.add({
      item: {
        id: itemId('ide', base),
        category: 'ide',
        name: `${app.name} caches`,
        icon: app.icon,
        path: base,
        sizeBytes,
        detail: `Compiled code, downloaded extension packages and logs. Quit ${app.name} first; it rebuilds them.`,
        recommended: true
      },
      paths: dirs,
      clean: async () => {
        let freed = 0
        for (const [i, d] of dirs.entries()) {
          await assertRemovableDir(d, [base])
          await removeDir(d)
          freed += sizes[i]
        }
        return freed
      }
    })
  }
}
