// Finds which runtimes a project folder (and its subfolders) asks for, from the
// version files each ecosystem already uses: .nvmrc, pubspec.lock, go.mod…
import { readdir, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import type { DetectedVersion, DiscoveredProject } from '../shared/types'

/** A version requirement read from one file, before it's tied to a folder. */
export interface VersionHint {
  tool: string
  /** As written in the file, e.g. `>=3.41.0` or `lts/iron` */
  raw: string
}

const MAX_DEPTH = 5
const MAX_DIRS = 4000
const MAX_FILE_BYTES = 512 * 1024

/** Folders that hold dependencies, build output or tool caches, never a project's own version files. */
const SKIP_DIRS = new Set([
  'node_modules', 'bower_components', 'vendor', 'Pods', 'Carthage', 'build', 'dist', 'out', 'target',
  'bin', 'obj', 'coverage', 'venv', 'env', '__pycache__', 'site-packages', 'DerivedData', 'tmp', 'temp', 'logs'
])

const unquote = (s: string): string => s.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
const firstLine = (s: string): string => s.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).find(Boolean) ?? ''

function json(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** First capture group, unquoted. */
const capture = (re: RegExp, text: string): string | null => {
  const m = re.exec(text)?.[1]
  return m ? unquote(m) : null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** `key: value` lines indented directly under a top-level YAML `block:` (enough for pubspec files). */
function yamlBlock(text: string, block: string): Record<string, string> {
  const out: Record<string, string> = {}
  let inside = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) inside = line.replace(/#.*/, '').trim() === `${block}:`
    else if (inside) {
      const m = /^\s{2}([\w-]+):\s*(.+?)\s*$/.exec(line.replace(/\s#.*/, ''))
      if (m) out[m[1]] = unquote(m[2])
    }
  }
  return out
}

/** asdf / .tool-versions names that differ from mise's. */
const ASDF_NAMES: Record<string, string> = { nodejs: 'node', golang: 'go' }

/** SDKMAN! vendor suffixes → mise's java vendor prefixes. */
const SDKMAN_VENDORS: Record<string, string> = {
  tem: 'temurin', zulu: 'zulu', amzn: 'corretto', librca: 'liberica', graal: 'graalvm',
  graalce: 'graalvm-community', oracle: 'oracle', open: 'openjdk', ms: 'microsoft', sapmchn: 'sapmachine', sem: 'semeru'
}

/** Reads the version hints in one file. Returns [] for files it doesn't recognise. */
export function hintsFromFile(name: string, text: string): VersionHint[] {
  const one = (tool: string, raw: string | null | undefined): VersionHint[] => (raw && raw.trim() ? [{ tool, raw: raw.trim() }] : [])

  switch (name) {
    case '.nvmrc':
    case '.node-version':
      return one('node', firstLine(text))
    case '.python-version':
      return one('python', firstLine(text))
    case '.ruby-version':
      return one('ruby', firstLine(text).replace(/^ruby-/, ''))
    case '.java-version':
      return one('java', firstLine(text))
    case '.terraform-version':
      return one('terraform', firstLine(text))
    case '.bun-version':
      return one('bun', firstLine(text))
    case '.go-version':
      return one('go', firstLine(text))
    case 'runtime.txt': {
      const m = /^python-(\S+)/.exec(firstLine(text))
      return one('python', m?.[1])
    }
    case 'rust-toolchain':
      return one('rust', firstLine(text))
    case 'rust-toolchain.toml':
      return one('rust', capture(/^\s*channel\s*=\s*(.+)$/m, text))
    case 'go.mod': {
      // `toolchain go1.22.3` is the exact Go that builds the module; `go 1.22` is the minimum.
      const toolchain = /^toolchain\s+go(\S+)/m.exec(text)?.[1]
      return one('go', toolchain ?? /^go\s+(\S+)/m.exec(text)?.[1])
    }
    case 'pyproject.toml':
      return one('python', capture(/^\s*requires-python\s*=\s*(.+)$/m, text))
    case 'Gemfile':
      return one('ruby', capture(/^\s*ruby\s+(['"][^'"]+['"])/m, text))
    case '.tool-versions':
      return text.split(/\r?\n/).flatMap((line) => {
        const [tool, version] = line.replace(/#.*/, '').trim().split(/\s+/)
        return tool && version ? one(ASDF_NAMES[tool] ?? tool, version) : []
      })
    case '.sdkmanrc':
      return text.split(/\r?\n/).flatMap((line) => {
        const m = /^\s*(\w+)\s*=\s*(\S+)/.exec(line.replace(/#.*/, ''))
        if (!m) return []
        if (m[1] !== 'java') return one(m[1], m[2])
        const v = /^(\d[\w.]*)-(\w+)$/.exec(m[2])
        return one('java', v ? (SDKMAN_VENDORS[v[2]] ? `${SDKMAN_VENDORS[v[2]]}-${v[1]}` : v[1]) : m[2])
      })
    case 'package.json': {
      const pkg = json(text)
      if (!pkg) return []
      const engines = (pkg.engines ?? {}) as Record<string, unknown>
      const volta = (pkg.volta ?? {}) as Record<string, unknown>
      const hints = [...one('node', str(volta.node) ?? str(engines.node))]
      // "pnpm@9.1.0+sha512.…" — npm ships with node, so it needs no pin of its own.
      const pm = /^(pnpm|yarn|bun)@([^+\s]+)/.exec(str(pkg.packageManager) ?? '')
      if (pm) hints.push(...one(pm[1], pm[2]))
      else for (const t of ['pnpm', 'yarn']) hints.push(...one(t, str(volta[t]) ?? str(engines[t])))
      return hints
    }
    case '.fvmrc': {
      const c = json(text)
      return one('flutter', str(c?.flutter) ?? str(c?.flutterSdkVersion))
    }
    case 'fvm_config.json':
      return one('flutter', str(json(text)?.flutterSdkVersion))
    case 'pubspec.lock': {
      // The lowest Flutter every resolved package works with; Dart comes with Flutter.
      const sdks = yamlBlock(text, 'sdks')
      return sdks.flutter ? one('flutter', sdks.flutter) : one('dart', sdks.dart)
    }
    case 'pubspec.yaml': {
      const env = yamlBlock(text, 'environment')
      const isFlutter = /^\s+sdk:\s*flutter\s*$/m.test(text)
      if (env.flutter) return one('flutter', env.flutter)
      return isFlutter ? [] : one('dart', env.sdk)
    }
    default:
      return []
  }
}

const VERSION_FILES = new Set([
  '.nvmrc', '.node-version', '.python-version', '.ruby-version', '.java-version', '.terraform-version', '.bun-version',
  '.go-version', 'runtime.txt', 'rust-toolchain', 'rust-toolchain.toml', 'go.mod', 'pyproject.toml', 'Gemfile',
  '.tool-versions', '.sdkmanrc', 'package.json', '.fvmrc', 'pubspec.lock', 'pubspec.yaml'
])

/**
 * Turns a requirement into a version mise can resolve, e.g. `^18.2.0` → `18`, `~1.4.2` → `1.4`,
 * `>=3.41.0` → `latest`. Pinning with `mise use --pin` then writes the newest matching release.
 * Returns null when there's no sensible mapping (the user picks a version by hand).
 */
export function toMiseSpec(raw: string): string | null {
  let s = unquote(raw).split('||')[0].trim().replace(/^v(?=\d)/, '')
  if (!s) return null
  if (/^(\*|x|latest|stable|any|node)$/i.test(s)) return 'latest'
  if (/^lts(\/.*)?$/i.test(s)) return 'lts'
  if (/^[\w.-]+-\d/.test(s) && !/^\d/.test(s)) return s // vendor-prefixed, e.g. temurin-21.0.2
  if (/^\d+(\.\d+)*([-+][\w.]+)?$/.test(s)) return s // already exact or a prefix: 3.12.2, 20, 1.79.0

  const parts = (v: string): string[] => v.replace(/^v/, '').split('.').filter((p) => /^\d+$/.test(p))
  const major = (v: string): string | null => {
    const p = parts(v)
    if (!p.length) return null
    return p[0] === '0' && p[1] ? `0.${p[1]}` : p[0]
  }

  let m: RegExpExecArray | null
  if ((m = /^\^\s*(\S+)/.exec(s))) return major(m[1])
  if ((m = /^~>?\s*(\S+)/.exec(s))) {
    const p = parts(m[1])
    return p.length ? p.slice(0, Math.max(1, p.length - 1)).join('.') : null
  }
  if ((m = /^(\d+)(\.\d+)?\.[x*]/i.exec(s))) return m[1] + (m[2] ?? '')
  if ((m = /^==\s*(\S+)/.exec(s))) return m[1].replace(/\.\*$/, '')
  if ((m = /^>=?\s*([\d.]+)/.exec(s))) {
    // No upper bound: the newest release satisfies it. `>=3.8 <3.12` keeps the minor; `>=3.5 <4` the major.
    const upper = /<=?\s*([\d.]+)/.exec(s)?.[1]
    if (!upper) return 'latest'
    const lowParts = parts(m[1])
    return parts(upper)[0] === lowParts[0] ? lowParts.slice(0, 2).join('.') : major(m[1])
  }
  s = s.replace(/^=\s*/, '')
  return /^\d+(\.\d+)*$/.test(s) ? s : null
}

/** Walks the project (not following symlinks) and returns every version requirement found. */
export async function scanProject(root: string): Promise<DetectedVersion[]> {
  const found: DetectedVersion[] = []
  let dirs = 0

  const visit = async (dir: string, depth: number): Promise<void> => {
    if (++dirs > MAX_DIRS) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    const files = entries.filter((e) => e.isFile() && VERSION_FILES.has(e.name)).map((e) => e.name)
    if (entries.some((e) => e.isDirectory() && e.name === '.fvm')) files.push('.fvm/fvm_config.json')

    for (const name of files) {
      const file = join(dir, name)
      let text: string
      try {
        text = await readFile(file, 'utf8')
      } catch {
        continue
      }
      if (text.length > MAX_FILE_BYTES) continue
      for (const h of hintsFromFile(name.split('/').pop()!, text)) {
        found.push({ ...h, spec: toMiseSpec(h.raw), file, dir, relDir: relative(root, dir) || '.' })
      }
    }

    if (depth >= MAX_DEPTH) return
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) await visit(join(dir, e.name), depth + 1)
    }
  }

  await visit(root, 0)

  // Flutter bundles its own Dart, so a separate Dart pin would only conflict with it.
  const hasFlutter = found.some((d) => d.tool === 'flutter')
  return found.filter((d) => !(hasFlutter && d.tool === 'dart'))
}

/** Folders people usually keep code in, relative to the home folder. */
const CODE_ROOTS = ['Developer', 'Projects', 'projects', 'code', 'Code', 'src', 'dev', 'Dev', 'workspace', 'Workspace', 'repos', 'git', 'GitHub', 'Documents/GitHub', 'Documents/Projects']

/**
 * Git repositories under the usual code folders whose files ask for a runtime,
 * excluding ones already tracked (and repositories inside them).
 */
export async function discoverProjects(tracked: string[], roots = CODE_ROOTS.map((r) => join(homedir(), r))): Promise<DiscoveredProject[]> {
  const repos: string[] = []
  const seen = new Set<string>()

  const visit = async (dir: string, depth: number): Promise<void> => {
    if (repos.length >= 300) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    if (entries.some((e) => e.name === '.git')) {
      repos.push(dir)
      return // a repository's own subfolders belong to it
    }
    if (depth >= 4) return
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) await visit(join(dir, e.name), depth + 1)
    }
  }

  for (const root of roots) {
    let real: string
    try {
      real = await realpath(root)
    } catch {
      continue
    }
    if (seen.has(real)) continue // e.g. code and Code on a case-insensitive disk
    seen.add(real)
    await visit(root, 0)
  }

  const fresh = [...new Set(repos)].filter((r) => !tracked.some((t) => r === t || isWithin(r, t)))
  const found = await Promise.all(
    fresh.map(async (path) => ({ path, tools: [...new Set((await scanProject(path)).map((d) => d.tool))].sort() }))
  )
  return found.filter((p) => p.tools.length > 0).sort((a, b) => a.path.localeCompare(b.path))
}

const isWithin = (child: string, parent: string): boolean => {
  const rel = relative(parent, child)
  return !!rel && !rel.startsWith('..') && !isAbsolute(rel)
}
