// Package-manager and build caches that are safe to clear: every tool here
// downloads or rebuilds what it needs the next time it runs.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { streamCommand } from '../miseService'
import { HOME, dirSize, isWin } from '../platform'
import { BREW_PREFIXES } from '../legacy/sources'
import { LOCAL, XDG_CACHE, envDir, isRealDir, itemId, pick, removeDir, runBoth, subdirs, type ScanContext, type Scanner } from './common'
import { assertRemovableDir } from './safety'

export interface CacheDef {
  name: string
  icon: string
  paths: string[]
  method: 'brew' | 'delete'
  detail: string
  /** Defaults to true: a pure cache */
  recommended?: boolean
  warning?: string
}

/** The cache folders MeezKit knows about on this OS. Nothing outside this list is ever cleared. */
export function cacheDefs(): CacheDef[] {
  const xdgData = envDir('XDG_DATA_HOME', join(HOME, '.local', 'share'))
  const lib = join(HOME, 'Library', 'Caches')
  const defs: CacheDef[] = [
    {
      name: 'Homebrew downloads',
      icon: 'homebrew',
      paths: pick([join(lib, 'Homebrew')], [join(XDG_CACHE, 'Homebrew')], []),
      method: 'brew',
      detail: 'Downloaded bottles and old versions. Cleared with brew cleanup -s.'
    },
    {
      name: 'npm cache',
      icon: 'node',
      paths: [isWin ? join(LOCAL, 'npm-cache', '_cacache') : join(HOME, '.npm', '_cacache')],
      method: 'delete',
      detail: 'Package tarballs. Same as npm cache clean --force.'
    },
    {
      name: 'pnpm store',
      icon: 'pnpm',
      paths: pick([join(HOME, 'Library', 'pnpm', 'store'), join(xdgData, 'pnpm', 'store')], [join(xdgData, 'pnpm', 'store')], [join(LOCAL, 'pnpm', 'store')]),
      method: 'delete',
      detail: 'Shared package store. pnpm downloads packages again on the next install.'
    },
    {
      name: 'Yarn cache',
      icon: 'yarn',
      paths: [...pick([join(lib, 'Yarn')], [join(XDG_CACHE, 'yarn')], [join(LOCAL, 'Yarn', 'Cache')]), join(HOME, '.yarn', 'berry', 'cache')],
      method: 'delete',
      detail: 'Package archives. Same as yarn cache clean.'
    },
    {
      name: 'pip cache',
      icon: 'python',
      paths: pick([join(lib, 'pip')], [join(XDG_CACHE, 'pip')], [join(LOCAL, 'pip', 'Cache')]),
      method: 'delete',
      detail: 'Downloaded wheels. Same as pip cache purge.'
    },
    {
      name: 'uv cache',
      icon: 'python',
      paths: isWin ? [join(LOCAL, 'uv', 'cache')] : [join(XDG_CACHE, 'uv')],
      method: 'delete',
      detail: 'Python packages and builds. Same as uv cache clean.'
    },
    {
      name: 'CocoaPods cache',
      icon: 'cocoapods',
      paths: pick([join(lib, 'CocoaPods')], [], []),
      method: 'delete',
      detail: 'Downloaded pods. Same as pod cache clean --all.'
    },
    {
      name: 'Gradle caches',
      icon: 'gradle',
      paths: [join(envDir('GRADLE_USER_HOME', join(HOME, '.gradle')), 'caches')],
      method: 'delete',
      detail: 'Dependencies and build outputs. Stop running Gradle daemons first (gradle --stop).'
    },
    {
      name: 'Cargo registry cache',
      icon: 'rust',
      paths: [join(envDir('CARGO_HOME', join(HOME, '.cargo')), 'registry', 'cache')],
      method: 'delete',
      detail: 'Downloaded crate archives. Cargo fetches them again when needed.'
    },
    {
      name: 'Go build cache',
      icon: 'go',
      paths: [envDir('GOCACHE', pick(join(lib, 'go-build'), join(XDG_CACHE, 'go-build'), join(LOCAL, 'go-build')))],
      method: 'delete',
      detail: 'Compiled packages. Same as go clean -cache.'
    },
    {
      name: 'Bun cache',
      icon: 'bun',
      paths: [join(envDir('BUN_INSTALL', join(HOME, '.bun')), 'install', 'cache')],
      method: 'delete',
      detail: 'Package tarballs. Same as bun pm cache rm.'
    },
    {
      name: 'Deno cache',
      icon: 'deno',
      paths: [envDir('DENO_DIR', pick(join(lib, 'deno'), join(XDG_CACHE, 'deno'), join(LOCAL, 'deno')))],
      method: 'delete',
      detail: 'Downloaded modules and compiled code. Same as deno clean.'
    },
    {
      name: 'Composer cache',
      icon: 'composer',
      paths: [join(HOME, '.composer', 'cache'), ...pick([join(lib, 'composer')], [join(XDG_CACHE, 'composer')], [join(LOCAL, 'Composer')])],
      method: 'delete',
      detail: 'PHP package archives. Same as composer clear-cache.'
    },
    {
      name: 'NuGet packages',
      icon: 'nuget',
      paths: [envDir('NUGET_PACKAGES', join(HOME, '.nuget', 'packages')), ...pick([], [join(XDG_CACHE, 'NuGetPackages')], [join(LOCAL, 'NuGet', 'v3-cache')])],
      method: 'delete',
      detail: '.NET packages. Same as dotnet nuget locals all --clear; restored on the next build.'
    },
    {
      name: 'Poetry cache',
      icon: 'poetry',
      paths: pick([join(lib, 'pypoetry')], [join(XDG_CACHE, 'pypoetry')], [join(LOCAL, 'pypoetry', 'Cache')]),
      method: 'delete',
      detail: 'Downloaded packages. Virtual environments in projects are not touched.'
    },
    {
      name: 'Swift Package Manager cache',
      icon: 'swift',
      paths: pick([join(lib, 'org.swift.swiftpm')], [join(XDG_CACHE, 'org.swift.swiftpm')], []),
      method: 'delete',
      detail: 'Cloned package repositories. Fetched again on the next resolve.'
    },
    {
      name: 'Carthage cache',
      icon: 'carthage',
      paths: pick([join(lib, 'org.carthage.CarthageKit')], [], []),
      method: 'delete',
      detail: 'Downloaded frameworks and repositories.'
    },
    {
      name: 'Electron downloads',
      icon: 'electron',
      paths: [...pick([join(lib, 'electron'), join(lib, 'electron-builder')], [join(XDG_CACHE, 'electron'), join(XDG_CACHE, 'electron-builder')], [join(LOCAL, 'electron', 'Cache'), join(LOCAL, 'electron-builder', 'Cache')])],
      method: 'delete',
      detail: 'Electron and electron-builder downloads. Fetched again on the next install or package.'
    },
    {
      name: 'node-gyp headers',
      icon: 'node',
      paths: pick([join(lib, 'node-gyp')], [join(XDG_CACHE, 'node-gyp')], [join(LOCAL, 'node-gyp', 'Cache')]),
      method: 'delete',
      detail: 'Node.js headers for building native modules.'
    },
    {
      name: 'Dart & Flutter pub cache',
      icon: 'dart',
      paths: [envDir('PUB_CACHE', pick(join(HOME, '.pub-cache'), join(HOME, '.pub-cache'), join(LOCAL, 'Pub', 'Cache')))],
      method: 'delete',
      detail: 'Every package your Dart and Flutter projects use.',
      warning: 'Projects need flutter pub get (or dart pub get) before their next build.',
      recommended: false
    },
    {
      name: 'Maven repository',
      icon: 'maven',
      paths: [join(HOME, '.m2', 'repository')],
      method: 'delete',
      detail: 'Every artifact your Maven and some Gradle builds downloaded.',
      warning: 'The next build downloads its dependencies again, which can take a while.',
      recommended: false
    }
  ]
  return defs.map((d) => ({ ...d, paths: [...new Set(d.paths)] }))
}

export const scanCaches: Scanner = async (ctx) => {
  const known = cacheDefs().flatMap((d) => d.paths)
  await Promise.all([scanConda(ctx), scanBrewAutoremove(ctx)])
  await Promise.all(
    cacheDefs().flatMap((d) =>
      d.paths.map(async (path) => {
        if (ctx.cancelled || !(await isRealDir(path))) return
        ctx.progress(path)
        const sizeBytes = await dirSize(path)
        ctx.add({
          item: {
            id: itemId('caches', path),
            category: 'caches',
            name: d.name,
            icon: d.icon,
            path,
            sizeBytes,
            detail: d.detail,
            warning: d.warning,
            recommended: d.recommended ?? true
          },
          clean: async (sender) => {
            if (!known.includes(path)) throw new Error('Refusing to clear an unknown folder.')
            await assertRemovableDir(path, [HOME])
            const prefix = d.method === 'brew' ? BREW_PREFIXES.find((p) => existsSync(join(p, 'bin', 'brew'))) : undefined
            if (prefix) {
              const res = await streamCommand(sender, join(prefix, 'bin', 'brew'), ['cleanup', '-s'], { label: 'brew cleanup -s' })
              if (!res.ok) throw new Error(`brew cleanup failed (exit ${res.code}). See the log for details.`)
            } else {
              await removeDir(path)
            }
            return Math.max(0, sizeBytes - (existsSync(path) ? await dirSize(path) : 0))
          }
        })
      })
    )
  )
}

// ---------- Conda: cleaned with conda's own command, never by deleting pkgs/ ----------

const CONDA_ROOTS = ['miniconda3', 'anaconda3', 'miniforge3', 'mambaforge', 'micromamba', join('opt', 'miniconda3'), join('opt', 'anaconda3')].map((d) =>
  join(HOME, d)
)

async function scanConda(ctx: ScanContext): Promise<void> {
  for (const root of CONDA_ROOTS) {
    const pkgs = join(root, 'pkgs')
    const bin = isWin ? join(root, 'Scripts', 'conda.exe') : join(root, 'bin', 'conda')
    if (ctx.cancelled || !existsSync(bin) || !(await isRealDir(pkgs))) continue
    ctx.progress(pkgs)
    const before = await dirSize(pkgs)
    ctx.add({
      item: {
        id: itemId('caches', pkgs),
        category: 'caches',
        name: `Conda packages (${root.split(/[\\/]/).pop()})`,
        icon: 'anaconda',
        path: pkgs,
        sizeBytes: before,
        detail: 'Downloaded tarballs and packages no environment uses. Cleared with conda clean --all.',
        recommended: true
      },
      clean: async (sender) => {
        const res = await streamCommand(sender, bin, ['clean', '--all', '--yes'], { label: 'conda clean --all' })
        if (!res.ok) throw new Error(`conda clean failed (exit ${res.code}). See the log for details.`)
        return Math.max(0, before - (await dirSize(pkgs)))
      }
    })
  }
}

// ---------- Homebrew: formulae installed only as dependencies of something since removed ----------

/** Formula names from `brew autoremove --dry-run`. */
export function parseAutoremove(out: string): string[] {
  const lines = out.split('\n')
  const start = lines.findIndex((l) => /^==> Would autoremove/i.test(l))
  if (start < 0) return []
  const names: string[] = []
  for (const l of lines.slice(start + 1)) {
    if (!l.trim() || l.startsWith('==>')) break
    if (/^[\w@.+-]+$/.test(l.trim())) names.push(l.trim())
  }
  return names
}

async function scanBrewAutoremove(ctx: ScanContext): Promise<void> {
  const prefix = BREW_PREFIXES.find((p) => existsSync(join(p, 'bin', 'brew')))
  if (!prefix || ctx.cancelled) return
  const brew = join(prefix, 'bin', 'brew')
  ctx.progress('brew autoremove --dry-run')
  let names: string[] = []
  try {
    const { stdout, stderr } = await runBoth(brew, ['autoremove', '--dry-run'], 120_000)
    names = parseAutoremove(stdout + '\n' + stderr)
  } catch {
    return
  }
  if (!names.length) return
  const cellar = join(prefix, 'Cellar')
  const kegs = (await subdirs(cellar)).filter((d) => names.includes(d.split(/[\\/]/).pop()!))
  const sizeBytes = (await Promise.all(kegs.map((k) => dirSize(k)))).reduce((a, b) => a + b, 0)
  ctx.add({
    item: {
      id: itemId('caches', 'brew-autoremove'),
      category: 'caches',
      name: 'Unused Homebrew dependencies',
      badge: `${names.length} formula${names.length === 1 ? '' : 'e'}`,
      icon: 'homebrew',
      sizeBytes,
      detail: `Installed only for formulae you've since removed: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}. Removed with brew autoremove.`,
      recommended: false
    },
    paths: kegs,
    clean: async (sender) => {
      const res = await streamCommand(sender, brew, ['autoremove'], { label: 'brew autoremove' })
      if (!res.ok) throw new Error(`brew autoremove failed (exit ${res.code}). See the log for details.`)
      return sizeBytes
    }
  })
}
