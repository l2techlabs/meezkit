// Points editors at the runtimes mise pinned for a project, so the IDE builds with
// the same Flutter / Python / Go the terminal uses.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import type { IdeSetting } from '../shared/types'
import { inspectProject, isInside } from './miseService'
import { isWin } from './platform'
import { scanProject } from './projectScan'

const VSCODE = '.vscode/settings.json'

/**
 * Removes // and /* *\/ comments and trailing commas from JSONC (VS Code's settings format).
 * `hadComments` tells the caller that rewriting the file would lose them.
 */
export function stripJsonc(text: string): { json: string; hadComments: boolean } {
  let out = ''
  let hadComments = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      const start = i
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++
      out += text.slice(start, i + 1)
    } else if (c === '/' && text[i + 1] === '/') {
      hadComments = true
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
    } else if (c === '/' && text[i + 1] === '*') {
      hadComments = true
      i = text.indexOf('*/', i + 2)
      if (i < 0) break
      i++
    } else out += c
  }
  return { json: out.replace(/,(\s*[}\]])/g, '$1'), hadComments }
}

function parseObject(json: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(json) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** VS Code settings that select a runtime, keyed by mise tool name. */
function vscodeKeys(tool: string, installPath: string): Record<string, unknown> {
  switch (tool) {
    case 'flutter':
      return { 'dart.flutterSdkPath': installPath }
    case 'dart':
      return { 'dart.sdkPath': installPath }
    case 'python':
      return { 'python.defaultInterpreterPath': isWin ? join(installPath, 'python.exe') : join(installPath, 'bin', 'python3') }
    case 'go':
      return { 'go.goroot': installPath }
    case 'ruby':
      return { 'rubyLsp.rubyVersionManager': { identifier: 'mise' } }
    default:
      return {}
  }
}

/** Java .properties escaping for a path value (Windows backslashes and drive colons). */
const propValue = (v: string): string => v.replace(/\\/g, '\\\\').replace(/:/g, '\\:')
const unpropValue = (v: string): string => v.replace(/\\(.)/g, '$1')

/** Sets `key=value` in a .properties file's text, replacing an existing line or appending one. */
export function setProperty(text: string, key: string, value: string): string {
  const line = `${key}=${propValue(value)}`
  const lines = text.split('\n')
  const i = lines.findIndex((l) => {
    const eq = l.indexOf('=')
    return eq > 0 && l.slice(0, eq).trim() === key
  })
  if (i >= 0) {
    lines[i] = line + (lines[i].endsWith('\r') ? '\r' : '')
    return lines.join('\n')
  }
  return `${text.replace(/\n?$/, '\n')}${line}\n`
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

const samePath = async (a: string, b: string): Promise<boolean> => {
  if (a === b) return true
  const [ra, rb] = await Promise.all([realpath(a).catch(() => a), realpath(b).catch(() => b)])
  return ra === rb
}

/** True when git tracks the file, so a machine-specific path in it would reach teammates. */
function gitTracked(project: string, file: string): Promise<boolean> {
  return new Promise((resolve) =>
    execFile('git', ['-C', project, 'ls-files', '--error-unmatch', file], { timeout: 10_000, windowsHide: true }, (err) =>
      resolve(!err)
    )
  )
}

/** Every editor setting MeezKit can write for the project's pinned runtimes, with what's there now. */
export async function ideSettings(project: string): Promise<IdeSetting[]> {
  // Read the pins from mise here rather than trusting paths sent by the UI.
  const { tools } = await inspectProject(project)
  const pinned = tools.filter((t) => t.pinnedHere && t.installed && t.installPath)
  const settings: IdeSetting[] = []

  const vsFile = join(project, VSCODE)
  const vsText = await readText(vsFile)
  const vs = vsText === null ? { json: '{}', hadComments: false } : stripJsonc(vsText)
  const current = parseObject(vs.json || '{}')
  const vsTracked = vsText !== null && (await gitTracked(project, VSCODE))
  for (const t of pinned) {
    for (const [key, value] of Object.entries(vscodeKeys(t.tool, t.installPath!))) {
      const now = current?.[key]
      const done =
        typeof value === 'string' && typeof now === 'string' ? await samePath(now, value) : JSON.stringify(now) === JSON.stringify(value)
      settings.push({
        tool: t.tool,
        editor: 'VS Code',
        file: VSCODE,
        key,
        value: typeof value === 'string' ? value : JSON.stringify(value),
        current: now === undefined ? undefined : typeof now === 'string' ? now : JSON.stringify(now),
        done,
        blocked: current === null ? 'settings.json isn’t valid JSON' : vs.hadComments ? 'settings.json has comments that would be lost' : undefined,
        tracked: vsTracked
      })
    }
  }

  // Flutter's Android build reads the SDK from android/local.properties, Android Studio too.
  const flutter = pinned.find((t) => t.tool === 'flutter')
  if (flutter) {
    const appDirs = new Set((await scanProject(project)).filter((d) => d.tool === 'flutter').map((d) => d.dir))
    for (const dir of appDirs) {
      const file = join(dir, 'android', 'local.properties')
      const text = await readText(file)
      if (text === null) continue
      const now = /^flutter\.sdk\s*=\s*(.*)$/m.exec(text)?.[1]
      const value = flutter.installPath!
      settings.push({
        tool: 'flutter',
        editor: 'Android Studio / Gradle',
        file: relative(project, file),
        key: 'flutter.sdk',
        value,
        current: now === undefined ? undefined : unpropValue(now.trim()),
        done: now !== undefined && (await samePath(unpropValue(now.trim()), value)),
        tracked: await gitTracked(project, relative(project, file))
      })
    }
  }
  return settings
}

/** Writes the given settings (only ones `ideSettings` offers for this project). */
export async function applyIdeSettings(project: string, keys: string[]): Promise<IdeSetting[]> {
  const offered = (await ideSettings(project)).filter((s) => keys.includes(`${s.file}#${s.key}`) && !s.done)
  const blocked = offered.find((s) => s.blocked)
  if (blocked) throw new Error(`Can’t update ${blocked.file}: ${blocked.blocked}.`)

  const byFile = new Map<string, IdeSetting[]>()
  for (const s of offered) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s])

  for (const [rel, list] of byFile) {
    const file = join(project, rel)
    if (!isInside(file, project)) throw new Error('Refusing to write outside the project.')
    const text = (await readText(file)) ?? ''
    if (rel === VSCODE) {
      const obj = text.trim() ? (JSON.parse(stripJsonc(text).json) as Record<string, unknown>) : {}
      for (const s of list) obj[s.key] = s.value.startsWith('{') ? JSON.parse(s.value) : s.value
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(obj, null, 2) + '\n', 'utf8')
    } else {
      let next = text
      for (const s of list) next = setProperty(next, s.key, s.value)
      if (!existsSync(file)) throw new Error(`${rel} no longer exists.`)
      await writeFile(file, next, 'utf8')
    }
  }
  return ideSettings(project)
}
