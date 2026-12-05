// Planning for the Projects page: grouping detected versions, choosing defaults, and what "Set up all" writes.
import type { DetectedVersion, InstalledVersion, ProjectTool } from '@shared/types'
import { compareVersions, isStable, satisfies } from '@shared/versions'
import { api } from '../store'

/** One `mise use --pin tool@version` run, in the project folder or a subfolder. */
export interface PinJob {
  tool: string
  version: string
  dir?: string
  /** Link this install found outside mise (FVM, nvm…) first, so nothing is downloaded */
  linkId?: string
  /** Where a linked copy comes from, e.g. FVM (for the preview) */
  source?: string
  /** `version` is a range like `3` or `latest`; --pin writes the newest match */
  auto?: boolean
}

export interface SpecGroup {
  id: string
  spec: string | null
  raws: string[]
  places: DetectedVersion[]
}

/** tool → the distinct versions asked for, each with where it was found. */
export function groupDetected(detected: DetectedVersion[]): [string, SpecGroup[]][] {
  const byTool = new Map<string, Map<string, SpecGroup>>()
  for (const d of detected) {
    const groups = byTool.get(d.tool) ?? new Map<string, SpecGroup>()
    byTool.set(d.tool, groups)
    const key = d.spec ?? `raw:${d.raw}`
    const g = groups.get(key) ?? { id: `${d.tool}|${key}`, spec: d.spec, raws: [], places: [] }
    groups.set(key, g)
    if (!g.raws.includes(d.raw)) g.raws.push(d.raw)
    g.places.push(d)
  }
  return [...byTool].sort(([a], [b]) => a.localeCompare(b)).map(([tool, groups]) => [tool, [...groups.values()]])
}

/** A path inside the project as shown in the UI, with / on every OS. */
export const slash = (p: string): string => p.split(/[\\/]/).join('/')

/** A detected file's location, e.g. `apps/mobile/pubspec.lock`. */
export const placeLabel = (d: DetectedVersion): string =>
  `${d.relDir === '.' ? '' : `${d.relDir}/`}${slash(d.file.slice(d.dir.length + 1))}`

export const uniqueDirs = (places: DetectedVersion[]): string[] => [...new Set(places.map((p) => p.dir))]

/** A version the user can pin, and how it gets onto the machine. */
export interface Choice {
  key: string
  version: string
  kind: 'installed' | 'link' | 'download'
  linkId?: string
  source?: string
}

export interface ToolChoices {
  /** Found outside mise (FVM, nvm, pyenv, Homebrew…) and not linked yet */
  link: Choice[]
  /** Released versions, newest first */
  remote: string[]
  loading: boolean
}

export const meetsAll = (version: string, raws: string[]): boolean => raws.every((r) => satisfies(version, r))
export const newestFirst = (a: Choice, b: Choice): number => compareVersions(b.version, a.version)

/** Options for one group: what's already on the machine first, then downloads that meet the requirement. */
/** How an automatic version reads: `newest 22.x`, `newest release`, or just `10.4.1` when it's already exact. */
export function autoLabel(spec: string): string {
  if (spec === 'latest') return 'newest release'
  if (spec === 'lts') return 'newest LTS'
  return /^\d+(\.\d+){2,}/.test(spec) || !/^\d+(\.\d+)?$/.test(spec) ? spec : `newest ${spec}.x`
}

/**
 * Options for one group: what's already on the machine first, then downloads that meet the requirement.
 * A version already pinned in the project stays the default while it still meets the requirement.
 */
export function groupChoices(tool: string, g: SpecGroup, installed: string[], found?: ToolChoices, pinned?: string) {
  const have = [
    ...[...new Set([...installed, ...(pinned ? [pinned] : [])])].map((v): Choice => ({ key: `i:${v}`, version: v, kind: 'installed' })),
    ...(found?.link ?? []).filter((c) => !installed.includes(c.version))
  ]
  const download: Choice[] = [
    ...(g.spec ? [{ key: 'd:auto', version: g.spec, kind: 'download' as const }] : []),
    ...(found?.remote ?? [])
      .filter((v) => isStable(v) && meetsAll(v, g.raws) && !have.some((c) => c.version === v))
      .slice(0, 15)
      .map((v): Choice => ({ key: `d:${v}`, version: v, kind: 'download' }))
  ]
  // Prefer a version already on the machine that meets every requirement: no download, and it's the one in use.
  const current = pinned && meetsAll(pinned, g.raws) ? have.find((c) => c.version === pinned) : undefined
  const best = current ?? [...have].filter((c) => isStable(c.version) && meetsAll(c.version, g.raws)).sort(newestFirst)[0]
  return { have: have.sort(newestFirst), download, fallback: best ?? download[0] ?? null, tool }
}

/** Pinned versions that no longer meet what the project's files ask for (e.g. after a pubspec.lock update). */
export function findDrift(detected: DetectedVersion[], tools: ProjectTool[]): { tool: string; pinned: string; unmet: DetectedVersion[] }[] {
  return tools
    .filter((t) => t.pinnedHere)
    .map((t) => ({ tool: t.tool, pinned: t.version, unmet: detected.filter((d) => d.tool === t.tool && !satisfies(t.version, d.raw)) }))
    .filter((d) => d.unmet.length > 0)
}

/**
 * What "Set up all" pins: a tool every folder agrees on goes in the project's mise.toml;
 * a tool whose folders need different versions gets a mise.toml in each of those folders.
 * Tools already pinned are left alone unless the pin no longer meets the requirements.
 */
export function setupPlan(groups: [string, SpecGroup[]][], chosen: (g: SpecGroup) => Choice | null, pinned: Map<string, string>): PinJob[] {
  return groups.flatMap(([tool, specs]) => {
    const current = pinned.get(tool)
    if (current && specs.every((g) => meetsAll(current, g.raws))) return []
    const usable = specs.map((g) => ({ g, c: chosen(g) })).filter((x) => x.c)
    const job = (c: Choice, dir?: string): PinJob => ({
      tool,
      version: c.version,
      dir,
      linkId: c.linkId,
      source: c.source,
      auto: c.key === 'd:auto'
    })
    if (usable.length === 1) return [job(usable[0].c!)]
    return usable.flatMap(({ g, c }) => uniqueDirs(g.places).map((dir) => job(c!, dir)))
  })
}

/** Copies of a tool found outside mise (FVM, nvm…) that can be linked, one per version. */
export async function loadLinkChoices(tool: string): Promise<Choice[]> {
  const ext = await api.external(tool)
  const link: Choice[] = []
  for (const i of ext.ok ? ext.data.installs : []) {
    if (i.status === 'linkable' && !link.some((c) => c.version === i.version)) {
      link.push({ key: `l:${i.id}`, version: i.version, kind: 'link', linkId: i.id, source: i.source })
    }
  }
  return link
}

/** The plan "Set up all" would run with every picker left on its default. */
export function defaultPlan(
  detected: DetectedVersion[],
  tools: ProjectTool[],
  installed: Record<string, InstalledVersion[]>,
  links: Record<string, Choice[]>
): PinJob[] {
  const pinned = new Map(tools.filter((t) => t.pinnedHere).map((t) => [t.tool, t.version]))
  return setupPlan(
    groupDetected(detected),
    (g) => {
      const tool = g.places[0].tool
      return groupChoices(tool, g, (installed[tool] ?? []).map((v) => v.version), { link: links[tool] ?? [], remote: [], loading: false })
        .fallback
    },
    pinned
  )
}

/** Human-readable list of what a plan writes, for the confirmation before running it. */
export function describePlan(jobs: PinJob[], project: string): string {
  return jobs
    .map((j) => {
      const where = j.dir && j.dir !== project ? slash(j.dir.slice(project.length + 1)) + '/' : ''
      const version = j.auto ? autoLabel(j.version) : j.version
      const how = j.linkId ? `  (link from ${j.source ?? 'existing copy'})` : ''
      return `${where}mise.toml  ${j.tool} = ${version}${how}`
    })
    .join('\n')
}
