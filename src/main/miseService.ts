import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { appendFile, lstat, mkdir, readdir, readFile, readlink } from 'node:fs/promises'
import { basename, delimiter, dirname, join, relative, resolve, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import {
  IPC,
  type InstalledVersion,
  type JobEvent,
  type JobResult,
  type MiseStatus,
  type ProjectInfo,
  type ProjectTool,
  type RecommendedVersion,
  type RegistryTool,
  type RemoteVersions,
  type SetupStatus,
  type ShellConfigResult
} from '../shared/types'
import {
  EXTRA_PATHS,
  HOME,
  MISE_CANDIDATES,
  MISE_DATA_DIR,
  addShimsToUserPath,
  findMiseViaShell,
  installCommand,
  installMethod,
  isExecutable,
  isWin,
  readUserPath,
  shellTargets,
  userShell
} from './platform'

/**
 * Apps started from Finder, the Start menu or a desktop launcher don't read
 * shell startup files, so their PATH misses mise, Homebrew and mise's shims.
 * Prepend those so mise and the build toolchains it spawns (openssl, readline,
 * libyaml, pkg-config…) resolve.
 */
export function augmentProcessPath(): void {
  const current = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  const merged = [...EXTRA_PATHS, ...current.filter((p) => !EXTRA_PATHS.includes(p))]
  process.env.PATH = merged.join(delimiter)
}

export function childEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: process.env.PATH,
    MISE_YES: '1', // never block on interactive confirmation prompts
    NO_COLOR: '1',
    CLICOLOR: '0',
    TERM: 'dumb',
    HOMEBREW_NO_AUTO_UPDATE: '1'
  }
}

let misePath: string | null = null

export async function resolveMise(force = false): Promise<string | null> {
  if (misePath && !force) return misePath
  const known = MISE_CANDIDATES.find(isExecutable)
  if (known) return (misePath = known)
  const viaShell = await findMiseViaShell()
  return (misePath = viaShell && isExecutable(viaShell) ? viaShell : null)
}

/** True when `child` is `parent` or inside it (works with both / and \\ separators). */
export function isInside(child: string, parent: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (!!rel && !rel.startsWith('..') && !isAbsolute(rel))
}

async function requireMise(): Promise<string> {
  const p = await resolveMise()
  if (!p) throw new Error('mise wasn’t found. Install it from the welcome screen, or see https://mise.jdx.dev/getting-started.html')
  return p
}

/** Run mise to completion and return stdout. Rejects with stderr on failure. */
export async function runMise(args: string[], cwd = HOME, timeout = 120_000): Promise<string> {
  return (await runMiseWithStderr(args, cwd, timeout)).stdout
}

/** Like runMise, but also returns stderr (where mise prints warnings) on success. */
async function runMiseWithStderr(
  args: string[],
  cwd = HOME,
  timeout = 120_000
): Promise<{ stdout: string; stderr: string }> {
  const bin = await requireMise()
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { cwd, env: childEnv(), timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr?.toString() || err.message).trim()
          reject(new Error(msg))
        } else resolve({ stdout: stdout.toString(), stderr: stderr.toString() })
      }
    )
  })
}

export async function getStatus(): Promise<MiseStatus> {
  const p = await resolveMise(true)
  if (!p) return { found: false, path: null, version: null, error: 'mise not found' }
  try {
    const out = await runMise(['--version'], HOME, 10_000)
    return { found: true, path: p, version: out.trim().split(/\s+/)[0] ?? null }
  } catch (e) {
    return { found: true, path: p, version: null, error: (e as Error).message }
  }
}

// ---------- Queries ----------

interface RawLsEntry {
  version: string
  requested_version?: string
  install_path?: string
  source?: { type: string; path: string }
  installed?: boolean
  active?: boolean
}
type RawLs = Record<string, RawLsEntry[]>

function parseJson<T>(out: string, fallback: T): T {
  const trimmed = out.trim()
  if (!trimmed) return fallback
  return JSON.parse(trimmed) as T
}

async function globalVersions(): Promise<RawLs> {
  return parseJson<RawLs>(await runMise(['ls', '--global', '--json']), {})
}

function toInstalled(entries: RawLsEntry[], globals: RawLsEntry[] = []): InstalledVersion[] {
  const globalSet = new Set(globals.map((g) => g.version))
  return entries
    .filter((e) => e.installed !== false)
    .map((e) => ({
      version: e.version,
      requestedVersion: e.requested_version,
      installPath: e.install_path ?? '',
      installed: e.installed ?? true,
      active: e.active ?? false,
      isGlobal: globalSet.has(e.version)
    }))
}

/** Marks versions that are `mise link`s to folders owned by another tool (FVM, nvm, Homebrew…). */
async function withLinkInfo(list: InstalledVersion[]): Promise<InstalledVersion[]> {
  return Promise.all(
    list.map(async (v) => {
      try {
        if (v.installPath && (await lstat(v.installPath)).isSymbolicLink()) {
          return { ...v, linkedTo: resolve(dirname(v.installPath), await readlink(v.installPath)) }
        }
      } catch {
        // not a link, or unreadable
      }
      return v
    })
  )
}

export async function listInstalled(tool: string): Promise<InstalledVersion[]> {
  const [all, globals] = await Promise.all([
    runMise(['ls', '--json', '--installed', tool]).then((o) => parseJson<RawLs | RawLsEntry[]>(o, {})),
    globalVersions()
  ])
  // `mise ls --json <tool>` returns an array for a single tool on some versions.
  const entries = Array.isArray(all) ? all : (all[tool] ?? [])
  return withLinkInfo(toInstalled(entries, globals[tool]))
}

export async function listAllInstalled(): Promise<Record<string, InstalledVersion[]>> {
  const [all, globals] = await Promise.all([
    runMise(['ls', '--json', '--installed']).then((o) => parseJson<RawLs>(o, {})),
    globalVersions()
  ])
  const result: Record<string, InstalledVersion[]> = {}
  for (const [tool, entries] of Object.entries(all)) result[tool] = await withLinkInfo(toInstalled(entries, globals[tool]))
  // `mise ls --installed` leaves out versions no config mentions when they're links (mise link),
  // but listing the tool by name includes them, so ask for any install folder it skipped.
  const folders = await readdir(join(MISE_DATA_DIR, 'installs')).catch(() => [] as string[])
  for (const name of folders.filter((n) => !result[n] && !n.startsWith('.') && /^[a-z0-9][\w.-]*$/i.test(n))) {
    const versions = await listInstalled(name).catch(() => [])
    if (versions.length) result[name] = versions
  }
  return result
}

export async function detectedTools(): Promise<string[]> {
  try {
    return Object.keys(parseJson<RawLs>(await runMise(['ls', '--json']), {}))
  } catch {
    return []
  }
}

const lines = (out: string): string[] =>
  out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

/** `ls-remote --json` adds release dates; fall back to plain text for backends that don't support it. */
export function parseRemote(out: string, dates: Record<string, string>): string[] {
  let rows: unknown
  try {
    rows = JSON.parse(out)
  } catch {
    return lines(out)
  }
  if (!Array.isArray(rows)) return lines(out)
  // Skip anything that isn't a { version } record rather than passing it to the UI.
  const versions: string[] = []
  for (const r of rows as { version?: unknown; created_at?: unknown }[]) {
    if (typeof r?.version !== 'string' || !r.version.trim()) continue
    versions.push(r.version)
    if (typeof r.created_at === 'string') dates[r.version] = r.created_at
  }
  return versions
}

/**
 * Versions mise lists only when its `minimum_release_age` delay is lifted.
 * (mise doesn't warn about hidden releases in --json mode, so compare the two lists.)
 */
export function heldBackVersions(shown: string[], all: string[]): string[] {
  const visible = new Set(shown)
  return all.filter((v) => !visible.has(v))
}

export async function listRemote(tool: string): Promise<RemoteVersions> {
  const dates: Record<string, string> = {}
  const [shownOut, allOut] = await Promise.all([
    runMise(['ls-remote', tool, '--json'], HOME, 60_000),
    // Older mise versions don't know this flag; then nothing counts as held back.
    runMise(['ls-remote', tool, '--json', '--minimum-release-age', '0d'], HOME, 60_000).catch(() => null)
  ])
  const shown = parseRemote(shownOut, dates) // oldest first, as mise prints them
  const all = allOut ? parseRemote(allOut, dates) : shown
  const heldBack = heldBackVersions(shown, all)
  const versions = all.length >= shown.length ? all : shown

  const recommended = await recommendedVersion(tool, new Set(versions), new Set(heldBack))
  return { versions: versions.reverse(), dates, cycles: [], heldBack, recommended }
}

async function miseLatest(spec: string): Promise<string | null> {
  try {
    return (await runMise(['latest', spec], HOME, 30_000)).trim() || null
  } catch {
    return null
  }
}

/** Flutter's own release feed: the authoritative source for which version is on the stable channel. */
const FLUTTER_RELEASES_URL = 'https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json'
let flutterStableCache: { at: number; value: { version: string; releasedAt: string } | null } | null = null

async function flutterStable(): Promise<{ version: string; releasedAt: string } | null> {
  if (flutterStableCache && Date.now() - flutterStableCache.at < 10 * 60_000) return flutterStableCache.value
  let value: { version: string; releasedAt: string } | null = null
  try {
    const res = await fetch(FLUTTER_RELEASES_URL, { signal: AbortSignal.timeout(8000) })
    const feed = (await res.json()) as {
      current_release: { stable: string }
      releases: { hash: string; version: string; channel: string; release_date: string }[]
    }
    const rel = feed.releases.find((r) => r.hash === feed.current_release.stable && r.channel === 'stable')
    if (rel) value = { version: rel.version.replace(/^v/, ''), releasedAt: rel.release_date }
  } catch {
    // Offline or feed changed: fall back to mise's own latest below.
  }
  flutterStableCache = { at: Date.now(), value }
  return value
}

async function recommendedVersion(
  tool: string,
  available: Set<string>,
  heldBack: Set<string>
): Promise<RecommendedVersion | null> {
  const name = tool.split(':').pop()

  if (name === 'flutter') {
    const stable = await flutterStable()
    if (stable && available.has(stable.version)) {
      return {
        version: stable.version,
        label: 'Stable channel',
        detail: heldBack.has(stable.version)
          ? 'Flutter’s current stable release (flutter.dev). It’s brand new, so mise doesn’t list it by default yet.'
          : 'Flutter’s current stable release (flutter.dev).',
        releasedAt: stable.releasedAt
      }
    }
  }

  if (name === 'node') {
    const lts = await miseLatest(`${tool}@lts`)
    if (lts && available.has(lts)) {
      return { version: lts, label: 'LTS', detail: 'Latest long-term-support release, recommended for most projects.' }
    }
  }

  const latest = await miseLatest(tool)
  return latest && available.has(latest)
    ? { version: latest, label: 'Latest stable', detail: 'Newest stable release mise recommends for this tool.' }
    : null
}

let registryCache: RegistryTool[] | null = null

export async function getRegistry(): Promise<RegistryTool[]> {
  if (registryCache) return registryCache
  const raw = parseJson<
    { short: string; backends?: string[]; description?: string; aliases?: string[] }[]
  >(await runMise(['registry', '--json', '--hide-aliased']), [])
  registryCache = raw.map((r) => ({
    name: r.short,
    description: r.description,
    backends: r.backends ?? [],
    aliases: r.aliases ?? []
  }))
  return registryCache
}

export async function inspectProject(projectPath: string): Promise<Omit<ProjectInfo, 'name' | 'exists'>> {
  try {
    const raw = parseJson<RawLs>(await runMise(['ls', '--current', '--json'], projectPath), {})
    const tools: ProjectTool[] = Object.entries(raw).flatMap(([tool, entries]) =>
      entries.map((e) => ({
        tool,
        version: e.version,
        requestedVersion: e.requested_version,
        installed: e.installed ?? false,
        installPath: e.install_path,
        sourcePath: e.source?.path,
        pinnedHere: !!e.source?.path && isInside(e.source.path, projectPath) && e.source.path !== projectPath
      }))
    )
    return { path: projectPath, tools }
  } catch (e) {
    const msg = (e as Error).message
    return { path: projectPath, tools: [], error: msg, untrusted: /not trusted/i.test(msg) }
  }
}

// ---------- Streaming jobs ----------

const jobs = new Map<string, ChildProcess>()

/**
 * Spawn a long-running command and stream stdout/stderr to the renderer over
 * IPC. Resolves when the process exits.
 */
export function streamCommand(
  sender: WebContents,
  bin: string,
  args: string[],
  opts: { cwd?: string; label: string }
): Promise<JobResult> {
  const jobId = randomUUID()
  const send = (e: JobEvent): void => {
    if (!sender.isDestroyed()) sender.send(IPC.jobEvent, e)
  }
  const command = [basename(bin).replace(/\.(exe|cmd)$/i, ''), ...args].join(' ')
  send({ jobId, type: 'start', command, label: opts.label })

  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: opts.cwd ?? HOME, env: childEnv(), windowsHide: true })
    jobs.set(jobId, child)
    child.stdout.on('data', (b: Buffer) => send({ jobId, type: 'data', stream: 'stdout', chunk: b.toString() }))
    child.stderr.on('data', (b: Buffer) => send({ jobId, type: 'data', stream: 'stderr', chunk: b.toString() }))
    let done = false
    const finish = (code: number | null, error?: string): void => {
      if (done) return
      done = true
      jobs.delete(jobId)
      send({ jobId, type: 'exit', code, error })
      resolve({ jobId, code, ok: code === 0 })
    }
    child.on('error', (err) => finish(null, err.message))
    child.on('close', (code) => finish(code))
  })
}

export async function streamMise(
  sender: WebContents,
  args: string[],
  opts: { cwd?: string; label: string }
): Promise<JobResult> {
  return streamCommand(sender, await requireMise(), args, opts)
}

export function cancelJob(jobId: string): void {
  jobs.get(jobId)?.kill('SIGTERM')
}

export function cancelAllJobs(): void {
  for (const child of jobs.values()) child.kill('SIGTERM')
}

// ---------- Onboarding: install mise & configure the shell ----------

async function readText(file: string): Promise<string> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return '' // a missing file just means "not configured yet"
  }
}

export async function checkSetup(): Promise<SetupStatus> {
  const [status, targets] = await Promise.all([getStatus(), shellTargets()])
  const integrations = await Promise.all(
    targets.map(async (t) => ({
      id: t.id,
      label: t.label,
      purpose: t.purpose,
      configured: t.isConfigured(t.file ? await readText(t.file) : await readUserPath().catch(() => ''))
    }))
  )
  return {
    platform: process.platform as SetupStatus['platform'],
    miseInstalled: status.found,
    misePath: status.path,
    miseVersion: status.version,
    integrations,
    installMethod: installMethod(),
    shell: userShell()
  }
}

/** Installs mise with the best method for this OS and streams the output to the log drawer. */
export async function installMise(sender: WebContents): Promise<JobResult> {
  const method = installMethod()
  const cmd = installCommand(method)
  if (!cmd) {
    throw new Error(
      isWin
        ? 'Neither winget nor Scoop was found. Install mise from https://mise.jdx.dev/getting-started.html, then click “check again”.'
        : 'curl wasn’t found. Install mise from https://mise.jdx.dev/getting-started.html, then click “check again”.'
    )
  }
  const [bin, args, label] = cmd
  const result = await streamCommand(sender, bin, args, { label })
  await resolveMise(true)
  return result
}

/** Idempotently adds mise to the shell startup files (and, on Windows, the user PATH). */
export async function configureShell(): Promise<ShellConfigResult> {
  const misePath = await resolveMise(true)
  const result: ShellConfigResult = { changed: [], alreadyConfigured: [] }
  for (const t of await shellTargets()) {
    if (t.file) {
      if (t.isConfigured(await readText(t.file))) {
        result.alreadyConfigured.push(t.label)
        continue
      }
      await mkdir(dirname(t.file), { recursive: true })
      await appendFile(t.file, t.snippet!(misePath), 'utf8')
      result.changed.push(t.label)
    } else {
      if (t.isConfigured(await readUserPath())) {
        result.alreadyConfigured.push(t.label)
        continue
      }
      await addShimsToUserPath()
      result.changed.push(t.label)
    }
  }
  return result
}
