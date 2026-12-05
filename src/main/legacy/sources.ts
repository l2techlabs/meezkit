import { access, constants, lstat, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { LegacyItem, LegacyKind, LinkTarget } from '../../shared/types'
import { HOME, MISE_DATA_DIR, dirSize, isLinux, isMac, isWin } from '../platform'

// Where other version managers and installers put runtimes, and how to read them.
export const MISE_INSTALLS = join(MISE_DATA_DIR, 'installs')
export const LOCALAPPDATA = process.env.LOCALAPPDATA || join(HOME, 'AppData', 'Local')
export const APPDATA = process.env.APPDATA || join(HOME, 'AppData', 'Roaming')
export const PROGRAM_FILES = process.env.ProgramFiles || 'C:\\Program Files'

/** asdf plugin names that differ from mise's tool names */
export const TOOL_ALIASES: Record<string, string> = { nodejs: 'node', golang: 'go' }
export const normTool = (t: string): string => TOOL_ALIASES[t] ?? t
export const cleanVersion = (v: string): string => v.trim().replace(/^v(?=\d)/, '')
export const SAFE_VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

export const idFor = (p: string): string => createHash('sha1').update(p).digest('hex').slice(0, 16)

// ---------- small fs helpers ----------

export async function readText(p: string): Promise<string | null> {
  try {
    return await readFile(p, 'utf8')
  } catch {
    return null
  }
}

export async function isDir(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory()
  } catch {
    return false
  }
}

export async function realOrSelf(p: string): Promise<string> {
  try {
    return await realpath(p)
  } catch {
    return resolve(p)
  }
}

export async function listDirs(dir: string, filter?: (n: string) => boolean): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((e) => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.'))
      .map((e) => e.name)
      .filter((n) => (filter ? filter(n) : true))
      .map((n) => join(dir, n))
  } catch {
    return []
  }
}

export async function userCanRemove(path: string): Promise<boolean> {
  try {
    const st = await lstat(path)
    await access(dirname(path), constants.W_OK)
    return st.uid === process.getuid?.()
  } catch {
    return false
  }
}

// ---------- reading real versions from install folders ----------

/** Works for FVM channel folders like `stable` and for plain git clones of Flutter. */
export async function flutterVersionAt(dir: string): Promise<string | null> {
  const json = await readText(join(dir, 'bin/cache/flutter.version.json'))
  if (json) {
    try {
      const v = (JSON.parse(json) as { frameworkVersion?: string }).frameworkVersion
      if (v) return v
    } catch {
      // fall through to the legacy `version` file
    }
  }
  return (await readText(join(dir, 'version')))?.trim().split('\n')[0] || null
}

export async function pythonFrameworkVersion(dir: string): Promise<string> {
  const header =
    (await readText(join(dir, 'include', `python${basename(dir)}`, 'patchlevel.h'))) ??
    (await readText(join(dir, 'Include', 'patchlevel.h')))
  return header?.match(/PY_VERSION\s+"([^"]+)"/)?.[1] ?? basename(dir)
}

export async function javaHomeVersion(home: string): Promise<string | null> {
  return (await readText(join(home, 'release')))?.match(/JAVA_VERSION="([^"]+)"/)?.[1] ?? null
}

export async function goRootVersion(dir: string): Promise<string | null> {
  return (await readText(join(dir, 'VERSION')))?.split('\n')[0].replace(/^go/, '') || null
}

// ---------- scan sources ----------

export interface ScanRoot {
  /** Platforms this source exists on (default: macOS and Linux) */
  os?: NodeJS.Platform[]
  kind: LegacyKind
  source: string
  /** Folder whose subfolders are versions; with `single`, the install folder itself */
  dir: string
  tool: string | ((versionDir: string) => string)
  nested?: boolean
  single?: boolean
  admin?: boolean
  filter?: (name: string) => boolean
  /** Folder to hand to `mise link` (defaults to the version folder) */
  linkPath?: (versionDir: string) => string
  /** Real version (defaults to the folder name) */
  version?: (versionDir: string) => Promise<string | null> | string | null
  /** Extra check that the folder really is an install */
  isInstall?: (dir: string) => Promise<boolean>
}

export const hasFlutterBin = (d: string): Promise<boolean> =>
  isDir(join(d, 'bin')).then((ok) => ok && (existsSync(join(d, 'bin', 'flutter')) || existsSync(join(d, 'bin', 'flutter.bat'))))
export const UNIX: NodeJS.Platform[] = ['darwin', 'linux']
export const MAC: NodeJS.Platform[] = ['darwin']
export const WIN: NodeJS.Platform[] = ['win32']

export const ALL_ROOTS: ScanRoot[] = [
  // ---- Python ----
  {
    os: MAC,
    kind: 'python-framework',
    source: 'Python.org installer',
    tool: 'python',
    dir: '/Library/Frameworks/Python.framework/Versions',
    filter: (n) => n !== 'Current',
    admin: true,
    version: pythonFrameworkVersion
  },
  ...[join(LOCALAPPDATA, 'Programs', 'Python'), PROGRAM_FILES].map(
    (dir): ScanRoot => ({
      os: WIN,
      kind: 'python-framework',
      source: 'Python.org installer',
      tool: 'python',
      dir,
      filter: (n) => /^Python\d/i.test(n),
      version: pythonFrameworkVersion
    })
  ),
  { kind: 'pyenv', source: 'pyenv', tool: 'python', dir: join(HOME, '.pyenv/versions') },
  { os: WIN, kind: 'pyenv', source: 'pyenv-win', tool: 'python', dir: join(HOME, '.pyenv', 'pyenv-win', 'versions') },

  // ---- Ruby ----
  { kind: 'rbenv', source: 'rbenv', tool: 'ruby', dir: join(HOME, '.rbenv/versions') },
  {
    kind: 'rvm',
    source: 'RVM',
    tool: 'ruby',
    dir: join(HOME, '.rvm/rubies'),
    filter: (n) => n !== 'default',
    version: (d) => basename(d).replace(/^ruby-/, '')
  },
  {
    os: WIN,
    kind: 'rubyinstaller',
    source: 'RubyInstaller',
    tool: 'ruby',
    dir: 'C:\\',
    filter: (n) => /^Ruby\d+(-x64|-arm)?$/i.test(n)
  },

  // ---- Flutter ----
  ...[join(HOME, 'fvm/versions'), ...(isWin ? [join(LOCALAPPDATA, 'fvm', 'versions')] : [])].map(
    (dir): ScanRoot => ({
      os: ['darwin', 'linux', 'win32'],
      kind: 'fvm',
      source: 'FVM',
      tool: 'flutter',
      dir,
      version: async (d) => (await flutterVersionAt(d)) ?? basename(d)
    })
  ),
  ...[
    'flutter',
    'development/flutter',
    'sdk/flutter',
    'Developer/flutter',
    ...(isLinux ? ['snap/flutter/common/flutter'] : []),
    ...(isWin ? ['src/flutter', 'dev/flutter'] : [])
  ].map(
    (rel): ScanRoot => ({
      os: ['darwin', 'linux', 'win32'],
      kind: 'flutter-manual',
      source: 'Flutter SDK (manual)',
      tool: 'flutter',
      dir: join(HOME, rel),
      single: true,
      isInstall: hasFlutterBin,
      version: flutterVersionAt
    })
  ),

  // ---- Node ----
  { kind: 'nvm', source: 'nvm', tool: 'node', dir: join(HOME, '.nvm/versions/node') },
  {
    os: WIN,
    kind: 'nvm',
    source: 'nvm-windows',
    tool: 'node',
    dir: process.env.NVM_HOME || join(APPDATA, 'nvm'),
    filter: (n) => /^v?\d/.test(n)
  },
  { kind: 'nodenv', source: 'nodenv', tool: 'node', dir: join(HOME, '.nodenv/versions') },
  ...[
    join(HOME, '.local/share/fnm/node-versions'),
    ...(isMac ? [join(HOME, 'Library/Application Support/fnm/node-versions')] : []),
    ...(isWin ? [join(APPDATA, 'fnm', 'node-versions')] : [])
  ].map(
    (dir): ScanRoot => ({
      os: ['darwin', 'linux', 'win32'],
      kind: 'fnm',
      source: 'fnm',
      tool: 'node',
      dir,
      linkPath: (d) => join(d, 'installation')
    })
  ),
  { kind: 'volta', source: 'Volta', tool: 'node', dir: join(HOME, '.volta/tools/image/node') },
  { os: WIN, kind: 'volta', source: 'Volta', tool: 'node', dir: join(LOCALAPPDATA, 'Volta', 'tools', 'image', 'node') },
  { kind: 'n', source: 'n', tool: 'node', dir: '/usr/local/n/versions/node' },

  // ---- Go ----
  { kind: 'goenv', source: 'goenv', tool: 'go', dir: join(HOME, '.goenv/versions') },
  {
    os: ['darwin', 'linux', 'win32'],
    kind: 'go-pkg',
    source: 'Go installer',
    tool: 'go',
    dir: isWin ? join(PROGRAM_FILES, 'Go') : '/usr/local/go',
    single: true,
    admin: true,
    isInstall: (d) => isDir(join(d, 'bin')),
    version: goRootVersion
  },

  // ---- Java ----
  {
    kind: 'sdkman',
    source: 'SDKMAN!',
    tool: (d) => basename(dirname(d)),
    dir: join(HOME, '.sdkman/candidates'),
    nested: true,
    filter: (n) => n !== 'current'
  },
  {
    os: MAC,
    kind: 'java-vm',
    source: 'System JDK',
    tool: 'java',
    dir: '/Library/Java/JavaVirtualMachines',
    filter: (n) => n.endsWith('.jdk'),
    admin: true,
    linkPath: (d) => join(d, 'Contents/Home'),
    version: async (d) => (await javaHomeVersion(join(d, 'Contents/Home'))) ?? basename(d).replace(/\.jdk$/, '')
  },
  {
    os: ['linux'],
    kind: 'java-vm',
    source: 'System JDK',
    tool: 'java',
    dir: '/usr/lib/jvm',
    filter: (n) => !n.startsWith('default'),
    admin: true,
    version: async (d) => (await javaHomeVersion(d)) ?? basename(d)
  },
  ...['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'Amazon Corretto'].map(
    (vendor): ScanRoot => ({
      os: WIN,
      kind: 'java-vm',
      source: 'System JDK',
      tool: 'java',
      dir: join(PROGRAM_FILES, vendor),
      filter: (n) => /jdk|jre|zulu|corretto/i.test(n),
      admin: true,
      version: async (d) => (await javaHomeVersion(d)) ?? basename(d)
    })
  ),

  // ---- Anything asdf manages ----
  {
    kind: 'asdf',
    source: 'asdf',
    tool: (d) => normTool(basename(dirname(d))),
    dir: join(HOME, '.asdf/installs'),
    nested: true
  }
]

export const ROOTS = ALL_ROOTS.filter((r) => (r.os ?? UNIX).includes(process.platform))

export async function linkTargetFor(tool: string, version: string, path: string): Promise<LinkTarget[]> {
  const v = cleanVersion(version)
  return SAFE_VERSION.test(v) && (await isDir(join(path, 'bin'))) ? [{ tool, version: v, path }] : []
  // (Windows installs such as nvm-windows keep node.exe at the top level; mise can't link those, so they're cleanup-only.)
}

export async function scanRoot(root: ScanRoot, sizes: boolean): Promise<LegacyItem[]> {
  let versionDirs: string[]
  if (root.single) {
    versionDirs = (await isDir(root.dir)) ? [root.dir] : []
  } else {
    const parents = root.nested ? await listDirs(root.dir) : [root.dir]
    versionDirs = (await Promise.all(parents.map((p) => listDirs(p, root.filter)))).flat()
  }
  if (root.isInstall) {
    const checks = await Promise.all(versionDirs.map((d) => root.isInstall!(d)))
    versionDirs = versionDirs.filter((_, i) => checks[i])
  }
  return Promise.all(
    versionDirs.map(async (path): Promise<LegacyItem> => {
      const tool = typeof root.tool === 'function' ? root.tool(path) : root.tool
      const version = (await root.version?.(path)) ?? basename(path)
      return {
        id: idFor(path),
        kind: root.kind,
        source: root.source,
        tool,
        version: cleanVersion(version),
        path,
        sizeBytes: sizes ? await dirSize(path) : 0,
        needsAdmin: root.admin ? true : !(await userCanRemove(path)),
        links: await linkTargetFor(tool, version, root.linkPath?.(path) ?? path),
        linkedInMise: false
      }
    })
  )
}

export const BREW_PREFIXES = isMac ? ['/opt/homebrew', '/usr/local'] : isLinux ? ['/home/linuxbrew/.linuxbrew', join(HOME, '.linuxbrew')] : []
export const BREW_FORMULA_RE = /^(python|ruby|node|go|openjdk|rust|deno|dart|php|elixir|erlang|kotlin)(@|$)/

/** Where each Homebrew formula keeps the folder that has `bin/` */
export function brewLinkPath(formula: string, versionDir: string): string {
  if (formula.startsWith('openjdk')) return join(versionDir, 'libexec/openjdk.jdk/Contents/Home')
  if (formula === 'go' || formula.startsWith('go@')) return join(versionDir, 'libexec')
  return versionDir
}

export async function scanHomebrew(sizes: boolean): Promise<LegacyItem[]> {
  const items: LegacyItem[] = []
  for (const prefix of BREW_PREFIXES) {
    for (const path of await listDirs(join(prefix, 'Cellar'), (n) => BREW_FORMULA_RE.test(n))) {
      const formula = basename(path)
      const tool = formula.startsWith('openjdk') ? 'java' : formula.split('@')[0]
      const versionDirs = await listDirs(path)
      const links = (
        await Promise.all(
          versionDirs.map((v) => linkTargetFor(tool, basename(v).replace(/_\d+$/, ''), brewLinkPath(formula, v)))
        )
      ).flat()
      items.push({
        id: idFor(path),
        kind: 'homebrew',
        source: `Homebrew (${prefix})`,
        tool,
        version: `${formula} ${versionDirs.map((v) => basename(v)).join(', ')}`.trim(),
        path,
        sizeBytes: sizes ? await dirSize(path) : 0,
        needsAdmin: false,
        links,
        linkedInMise: false
      })
    }

    // The Flutter SDK is distributed as a cask, not a formula (macOS only).
    const cask = join(prefix, 'Caskroom/flutter')
    if (isMac && (await isDir(cask))) {
      const versionDirs = await listDirs(cask)
      const links = (
        await Promise.all(
          versionDirs.map(async (v) => {
            const sdk = join(v, 'flutter')
            return linkTargetFor('flutter', (await flutterVersionAt(sdk)) ?? basename(v), sdk)
          })
        )
      ).flat()
      items.push({
        id: idFor(cask),
        kind: 'homebrew-cask',
        source: `Homebrew cask (${prefix})`,
        tool: 'flutter',
        version: `flutter ${versionDirs.map((v) => basename(v)).join(', ')}`.trim(),
        path: cask,
        sizeBytes: sizes ? await dirSize(cask) : 0,
        needsAdmin: false,
        links,
        linkedInMise: false
      })
    }
  }
  return items
}

export const SCOOP_APP_RE = /^(python\d*|ruby|nodejs(-lts)?|go|openjdk\d*|temurin\d*-jdk|flutter|deno|bun|php|dart|kotlin|elixir|erlang|rust)$/i

/** Scoop installs each app under ~/scoop/apps/<app>/<version>, plus a `current` junction. */
export async function scanScoop(sizes: boolean): Promise<LegacyItem[]> {
  if (!isWin) return []
  const items: LegacyItem[] = []
  for (const path of await listDirs(join(HOME, 'scoop', 'apps'), (n) => SCOOP_APP_RE.test(n))) {
    const app = basename(path)
    const tool = /^python/i.test(app)
      ? 'python'
      : /^nodejs/i.test(app)
        ? 'node'
        : /^(openjdk|temurin)/i.test(app)
          ? 'java'
          : app.toLowerCase()
    const versions = (await listDirs(path, (n) => n !== 'current')).map((v) => basename(v))
    items.push({
      id: idFor(path),
      kind: 'scoop',
      source: 'Scoop',
      tool,
      version: `${app} ${versions.join(', ')}`.trim(),
      path,
      sizeBytes: sizes ? await dirSize(path) : 0,
      needsAdmin: false,
      links: (await Promise.all(versions.map((v) => linkTargetFor(tool, v, join(path, v))))).flat(),
      linkedInMise: false
    })
  }
  return items
}

/** Real paths that mise installs currently link to. */
