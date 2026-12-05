// mise features beyond installing versions: updates, doctor, project tasks and env vars.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { WebContents } from 'electron'
import type { DoctorReport, JobResult, MiseTask, OutdatedTool, ProjectEnv } from '../shared/types'
import { childEnv, resolveMise, runMise, streamMise } from './miseService'
import { HOME } from './platform'

const parseJson = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}

// ---------- updates ----------

type RawOutdated = Record<string, { requested?: string; current?: string; latest?: string; source?: { path?: string } }>

export function parseOutdated(json: string): OutdatedTool[] {
  return Object.entries(parseJson<RawOutdated>(json, {}))
    .filter(([, o]) => o.current && o.latest && o.current !== o.latest)
    .map(([tool, o]) => ({ tool, requested: o.requested ?? '', current: o.current!, latest: o.latest!, source: o.source?.path }))
    .sort((a, b) => a.tool.localeCompare(b.tool))
}

export async function outdated(bump: boolean): Promise<OutdatedTool[]> {
  return parseOutdated(await runMise(['outdated', '--json', ...(bump ? ['--bump'] : [])], HOME, 180_000))
}

export function upgrade(sender: WebContents, tool: string | null, bump: boolean): Promise<JobResult> {
  const args = ['upgrade', ...(bump ? ['--bump'] : []), ...(tool ? [tool] : [])]
  return streamMise(sender, args, { label: tool ? `Upgrade ${tool}${bump ? ' (new major)' : ''}` : 'Upgrade all tools' })
}

// ---------- doctor ----------

/** Runs mise and returns stdout + stderr even when it exits non-zero (doctor does when it finds problems). */
async function miseOutput(args: string[]): Promise<string> {
  const bin = await resolveMise()
  if (!bin) throw new Error('mise wasn’t found.')
  return new Promise((resolve) => {
    execFile(bin, args, { cwd: HOME, env: childEnv(), timeout: 60_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (_err, stdout, stderr) =>
      resolve(`${stdout ?? ''}${stderr ? `\n${stderr}` : ''}`.trim())
    )
  })
}

export async function doctor(): Promise<DoctorReport> {
  const [json, text] = await Promise.all([miseOutput(['doctor', '--json']), miseOutput(['doctor'])])
  const d = parseJson<{
    version?: string
    activated?: boolean
    shims_on_path?: boolean
    self_update_available?: boolean
    config_files?: string[]
  }>(json.slice(json.indexOf('{')), {})
  return {
    version: d.version ?? '',
    activated: !!d.activated,
    shimsOnPath: !!d.shims_on_path,
    selfUpdateAvailable: !!d.self_update_available,
    configFiles: Array.isArray(d.config_files) ? d.config_files : [],
    text
  }
}

// ---------- project tasks ----------

export const TASK_RE = /^[A-Za-z0-9_][A-Za-z0-9_:./-]*$/

export function parseTasks(json: string): MiseTask[] {
  const raw = parseJson<{ name?: string; description?: string; source?: string; global?: boolean; hide?: boolean }[]>(json, [])
  return (Array.isArray(raw) ? raw : [])
    .filter((t) => typeof t.name === 'string' && TASK_RE.test(t.name) && !t.hide)
    .map((t) => ({ name: t.name!, description: t.description ?? '', source: t.source ?? '', global: !!t.global }))
}

export async function tasks(project: string): Promise<MiseTask[]> {
  return parseTasks(await runMise(['tasks', 'ls', '--json'], project, 60_000))
}

export function runTask(sender: WebContents, project: string, task: string): Promise<JobResult> {
  if (!TASK_RE.test(task)) throw new Error('Invalid task name.')
  return streamMise(sender, ['run', task], { cwd: project, label: `Run ${task}` })
}

// ---------- project env vars ----------

/** Project config files mise reads, in the order `mise set` would pick. */
const CONFIG_NAMES = ['mise.toml', '.mise.toml', 'mise/config.toml', '.mise/config.toml', '.config/mise.toml', '.config/mise/config.toml']
export const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

export const projectConfig = (project: string): string | null =>
  CONFIG_NAMES.map((n) => join(project, n)).find((p) => existsSync(p)) ?? null

/** `KEY = "value"` lines from `mise config get env` (other value shapes are shown as written). */
export function parseEnvToml(toml: string): { key: string; value: string }[] {
  const vars: { key: string; value: string }[] = []
  for (const line of toml.split('\n')) {
    if (line.trimStart().startsWith('[')) break // a sub-table such as [_] (env files, paths) — not plain variables
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/.exec(line)
    if (!m) continue
    const raw = m[2]
    let value = raw
    if (raw.startsWith('"')) value = parseJson<string>(raw, raw)
    else if (raw.startsWith("'") && raw.endsWith("'")) value = raw.slice(1, -1)
    vars.push({ key: m[1], value })
  }
  return vars
}

export async function env(project: string): Promise<ProjectEnv> {
  const file = projectConfig(project)
  if (!file) return { file: null, vars: [] }
  const toml = await runMise(['config', 'get', '-f', file, 'env'], project, 30_000).catch(() => '')
  return { file, vars: parseEnvToml(toml) }
}

export async function envSet(project: string, key: string, value: string): Promise<ProjectEnv> {
  if (!KEY_RE.test(key)) throw new Error('Variable names use letters, digits and _ and can’t start with a digit.')
  if (typeof value !== 'string' || /[\r\n]/.test(value)) throw new Error('Values must be a single line.')
  const file = projectConfig(project)
  await runMise(['set', ...(file ? ['--file', file] : []), `${key}=${value}`], project, 30_000)
  return env(project)
}

export async function envUnset(project: string, key: string): Promise<ProjectEnv> {
  if (!KEY_RE.test(key)) throw new Error('Invalid variable name.')
  const file = projectConfig(project)
  if (!file) throw new Error('This project has no mise config file.')
  await runMise(['unset', '--file', file, key], project, 30_000)
  return env(project)
}
