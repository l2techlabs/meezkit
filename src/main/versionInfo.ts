// Per-version details (support status, release dates, release notes) from each
// language's own public sources. Everything here is read-only, cached, and
// degrades to "no extra info" when offline.
import type { SupportCycle, VersionDetails } from '../shared/types'
import { cycleFor } from '../shared/versions'
import { getRegistry } from './miseService'

const TIMEOUT = 10_000
const HOUR = 60 * 60_000

const cache = new Map<string, { at: number; value: unknown }>()

async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.value as T
  const value = await load()
  cache.set(key, { at: Date.now(), value })
  return value
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<{ status: number; data: T | null }> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) })
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : null }
}

async function getText(url: string): Promise<string | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) })
  return res.ok ? res.text() : null
}

const shortName = (tool: string): string => tool.split(':').pop() ?? tool

// ---------- support windows (endoflife.date) ----------

/** mise tool name → endoflife.date product */
const EOL_PRODUCTS: Record<string, string> = {
  python: 'python',
  ruby: 'ruby',
  node: 'nodejs',
  go: 'go',
  php: 'php',
  elixir: 'elixir',
  erlang: 'erlang',
  deno: 'deno',
  bun: 'bun',
  kotlin: 'kotlin'
}

interface EolRelease {
  name: string
  releaseDate?: string
  isLts?: boolean
  isEoas?: boolean
  eoasFrom?: string | null
  isEol?: boolean
  eolFrom?: string | null
}

export async function supportCycles(tool: string): Promise<SupportCycle[]> {
  const product = EOL_PRODUCTS[shortName(tool)]
  if (!product) return []
  try {
    return await cached(`eol:${product}`, 6 * HOUR, async () => {
      const { data } = await getJson<{ result: { releases: EolRelease[] } }>(
        `https://endoflife.date/api/v1/products/${product}`
      )
      return (data?.result.releases ?? []).map(
        (r): SupportCycle => ({
          name: r.name,
          status: r.isEol ? 'eol' : r.isEoas ? 'security' : 'active',
          isLts: !!r.isLts,
          releasedAt: r.releaseDate,
          activeUntil: r.eoasFrom ?? undefined,
          eolAt: r.eolFrom ?? undefined
        })
      )
    })
  } catch {
    return []
  }
}


// ---------- release notes ----------

interface GithubRelease {
  body?: string
  html_url: string
  published_at?: string
}

/** GitHub allows 60 unauthenticated requests/hour, so cache hits and misses alike. */
async function githubRelease(repo: string, tags: string[]): Promise<{ release?: GithubRelease; rateLimited?: boolean }> {
  for (const tag of tags) {
    const key = `gh:${repo}@${tag}`
    const hit = cache.get(key)
    if (hit) {
      if (hit.value) return { release: hit.value as GithubRelease }
      continue
    }
    try {
      const { status, data } = await getJson<GithubRelease>(
        `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
        { Accept: 'application/vnd.github+json', 'User-Agent': 'MeezKit' }
      )
      if (status === 403 || status === 429) return { rateLimited: true }
      cache.set(key, { at: Date.now(), value: data })
      if (data) return { release: data }
    } catch {
      return {}
    }
  }
  return {}
}

/** GitHub repo for tools installed from GitHub (registry backends like `aqua:owner/repo`). */
async function githubRepoFor(tool: string): Promise<string | null> {
  const direct = tool.match(/^(?:github|aqua|ubi):([\w.-]+\/[\w.-]+)/)?.[1]
  if (direct) return direct
  try {
    const entry = (await getRegistry()).find((r) => r.name === tool)
    for (const b of entry?.backends ?? []) {
      const repo = b.match(/^(?:github|aqua|ubi):([\w.-]+\/[\w.-]+)/)?.[1]
      if (repo) return repo
    }
  } catch {
    // registry unavailable
  }
  return null
}

/** The notes under `### [<version>]` in Flutter's CHANGELOG.md, up to the next heading. */
export function changelogSection(text: string, version: string): string | null {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.startsWith(`### [${version}]`))
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l))
  return (
    lines
      .slice(start + 1, end < 0 ? undefined : end)
      .join('\n')
      .trim() || null
  )
}

/** Flutter's stable hotfix notes for one version. */
async function flutterChangelog(version: string): Promise<string | null> {
  const text = await cached('flutter:changelog', 6 * HOUR, () =>
    getText('https://raw.githubusercontent.com/flutter/flutter/stable/CHANGELOG.md').catch(() => null)
  )
  return text ? changelogSection(text, version) : null
}

const MAX_NOTES = 60_000

/** Core mise tools whose release notes live in GitHub Releases */
const KNOWN_REPOS: Record<string, string> = {
  ruby: 'ruby/ruby',
  node: 'nodejs/node',
  deno: 'denoland/deno',
  bun: 'oven-sh/bun',
  zig: 'ziglang/zig',
  rust: 'rust-lang/rust'
}

export async function versionDetails(tool: string, version: string, releasedAt?: string): Promise<VersionDetails> {
  const name = shortName(tool)
  const details: VersionDetails = { tool, version, releasedAt }

  const cycles = await supportCycles(tool)
  details.cycle = cycleFor(version, cycles)

  if (name === 'node') {
    try {
      const index = await cached('node:index', 6 * HOUR, async () => {
        const { data } = await getJson<{ version: string; date: string; lts: string | false; security: boolean; npm?: string }[]>(
          'https://nodejs.org/dist/index.json'
        )
        return data ?? []
      })
      const entry = index.find((e) => e.version === `v${version}`)
      if (entry) {
        details.node = { lts: entry.lts || null, security: entry.security, npm: entry.npm }
        details.releasedAt ??= entry.date
      }
    } catch {
      // offline
    }
  }

  // Release notes: inline when a source publishes them as text, a link otherwise.
  const [major, minor, patch] = version.split('.')
  if (name === 'flutter') {
    const section = await flutterChangelog(version)
    if (section) {
      details.notes = {
        markdown: section,
        source: 'Flutter CHANGELOG',
        url: `https://github.com/flutter/flutter/blob/stable/CHANGELOG.md`
      }
    }
    details.notesUrl = `https://docs.flutter.dev/release/release-notes/release-notes-${major}.${minor}.0`
  } else if (name === 'python') {
    if (/^\d+\.\d+\.\d+[a-z0-9]*$/.test(version)) {
      details.notesUrl = `https://www.python.org/downloads/release/python-${version.replace(/\./g, '')}/`
    }
  } else if (name === 'go') {
    details.notesUrl =
      patch && patch !== '0' ? `https://go.dev/doc/devel/release#go${version}` : `https://go.dev/doc/go${major}.${minor}`
  } else {
    const repo = KNOWN_REPOS[name] ?? (await githubRepoFor(tool))
    if (repo) {
      const tags =
        name === 'ruby'
          ? Number(major) >= 4
            ? [`v${version}`, `v${version.replace(/\./g, '_')}`]
            : [`v${version.replace(/\./g, '_')}`, `v${version}`]
          : name === 'bun'
            ? [`bun-v${version}`]
            : [`v${version}`, version]
      const { release, rateLimited } = await githubRelease(repo, tags)
      if (release?.body) {
        details.notes = {
          markdown: release.body.length > MAX_NOTES ? release.body.slice(0, MAX_NOTES) + '\n\n…' : release.body,
          source: `GitHub · ${repo}`,
          url: release.html_url
        }
        details.releasedAt ??= release.published_at
      } else {
        details.notesUrl = release?.html_url ?? `https://github.com/${repo}/releases`
        if (rateLimited) details.notesError = 'GitHub’s hourly limit for release notes was reached. Try again later.'
      }
    }
  }

  return details
}
