// Projects page: runtimes found in the project's own files, and the "pin any version" form.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pin, ScanSearch, Sparkles } from 'lucide-react'
import type { DetectedVersion, InstalledVersion, ProjectTool, RecommendedVersion } from '@shared/types'
import { compareVersions, isStable, satisfies } from '@shared/versions'
import { api } from '../store'
import { Badge, Button, Panel, SectionHeader, Spinner, ToolIcon, cn } from './ui'

/** One `mise use --pin tool@version` run, in the project folder or a subfolder. */
export interface PinJob {
  tool: string
  version: string
  dir?: string
  /** Link this install found outside mise (FVM, nvm…) first, so nothing is downloaded */
  linkId?: string
}

interface SpecGroup {
  id: string
  spec: string | null
  raws: string[]
  places: DetectedVersion[]
}

/** tool → the distinct versions asked for, each with where it was found. */
function groupDetected(detected: DetectedVersion[]): [string, SpecGroup[]][] {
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

const uniqueDirs = (places: DetectedVersion[]): string[] => [...new Set(places.map((p) => p.dir))]

/** A version the user can pin, and how it gets onto the machine. */
interface Choice {
  key: string
  version: string
  kind: 'installed' | 'link' | 'download'
  linkId?: string
  source?: string
}

interface ToolChoices {
  /** Found outside mise (FVM, nvm, pyenv, Homebrew…) and not linked yet */
  link: Choice[]
  /** Released versions, newest first */
  remote: string[]
  loading: boolean
}

const meetsAll = (version: string, raws: string[]): boolean => raws.every((r) => satisfies(version, r))
const newestFirst = (a: Choice, b: Choice): number => compareVersions(b.version, a.version)

/** Options for one group: what's already on the machine first, then downloads that meet the requirement. */
function groupChoices(tool: string, g: SpecGroup, installed: string[], found?: ToolChoices) {
  const have = [
    ...installed.map((v): Choice => ({ key: `i:${v}`, version: v, kind: 'installed' })),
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
  const best = [...have].filter((c) => isStable(c.version) && meetsAll(c.version, g.raws)).sort(newestFirst)[0]
  return { have: have.sort(newestFirst), download, fallback: best ?? download[0] ?? null, tool }
}

/**
 * What "Set up all" pins: a tool every folder agrees on goes in the project's mise.toml;
 * a tool whose folders need different versions gets a mise.toml in each of those folders.
 */
function setupPlan(groups: [string, SpecGroup[]][], chosen: (g: SpecGroup) => Choice | null, pinnedHere: Set<string>): PinJob[] {
  return groups.flatMap(([tool, specs]) => {
    if (pinnedHere.has(tool)) return []
    const usable = specs.map((g) => ({ g, c: chosen(g) })).filter((x) => x.c)
    const job = (c: Choice, dir?: string): PinJob => ({ tool, version: c.version, dir, linkId: c.linkId })
    if (usable.length === 1) return [job(usable[0].c!)]
    return usable.flatMap(({ g, c }) => uniqueDirs(g.places).map((dir) => job(c!, dir)))
  })
}

export function DetectedSection({
  path,
  detected,
  tools,
  installed,
  busy,
  onPin,
  onPickManually
}: {
  path: string
  detected: DetectedVersion[] | null
  tools: ProjectTool[]
  installed?: Record<string, InstalledVersion[]>
  busy: string | null
  onPin: (key: string, jobs: PinJob[], success: string) => void
  onPickManually: (tool: string) => void
}): ReactNode {
  const pinned = useMemo(() => new Map(tools.filter((t) => t.pinnedHere).map((t) => [t.tool, t.version])), [tools])
  const groups = useMemo(() => groupDetected(detected ?? []), [detected])
  const toolNames = groups.map(([t]) => t).join(',')
  const [found, setFound] = useState<Record<string, ToolChoices>>({})
  const [picked, setPicked] = useState<Record<string, string>>({})

  // For each tool: copies already on this machine outside mise, and the released versions.
  useEffect(() => {
    if (!toolNames) return
    let cancelled = false
    for (const tool of toolNames.split(',')) {
      setFound((f) => ({ ...f, [tool]: { link: [], remote: [], loading: true } }))
      Promise.all([api.external(tool), api.remote(tool)]).then(([ext, rem]) => {
        if (cancelled) return
        const link: Choice[] = []
        for (const i of ext.ok ? ext.data.installs : []) {
          if (i.status === 'linkable' && !link.some((c) => c.version === i.version)) {
            link.push({ key: `l:${i.id}`, version: i.version, kind: 'link', linkId: i.id, source: i.source })
          }
        }
        setFound((f) => ({ ...f, [tool]: { link, remote: rem.ok ? rem.data.versions : [], loading: false } }))
      })
    }
    return () => {
      cancelled = true
    }
  }, [toolNames])

  const optionsFor = (tool: string, g: SpecGroup): ReturnType<typeof groupChoices> =>
    groupChoices(tool, g, (installed?.[tool] ?? []).map((v) => v.version), found[tool])
  const chosen = (tool: string, g: SpecGroup): Choice | null => {
    const o = optionsFor(tool, g)
    return [...o.have, ...o.download].find((c) => c.key === picked[g.id]) ?? o.fallback
  }
  const plan = setupPlan(groups, (g) => chosen(g.places[0].tool, g), new Set(pinned.keys()))
  const stillLoading = groups.some(([t]) => found[t]?.loading !== false)

  return (
    <section>
      <SectionHeader title="Runtimes this project uses">
        {plan.length > 0 && (
          <Button
            size="sm"
            variant="primary"
            icon={<Sparkles className="size-3" />}
            loading={busy === 'setup'}
            disabled={!!busy || stillLoading}
            onClick={() => onPin('setup', plan, `Set up mise with ${plan.length === 1 ? '1 pin' : `${plan.length} pins`}`)}
          >
            Set up all
          </Button>
        )}
      </SectionHeader>
      <Panel>
        {detected === null ? (
          <div className="flex items-center justify-center gap-2 p-5 text-xs text-neutral-500">
            <Spinner /> Looking through the project’s files…
          </div>
        ) : groups.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-5 text-xs text-neutral-500">
            <ScanSearch className="size-4" />
            No version files found (.nvmrc, pubspec.lock, go.mod, .python-version…). Pick a runtime below.
          </div>
        ) : (
          groups.map(([tool, specs]) => (
            <div key={tool} className="flex gap-3 border-b border-black/5 px-4 py-3 last:border-b-0 dark:border-white/5">
              <ToolIcon tool={tool} size={26} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{tool}</span>
                  {pinned.has(tool) ? (
                    <Badge tone="green">Pinned {pinned.get(tool)}</Badge>
                  ) : (
                    specs.length > 1 && <Badge tone="amber">{specs.length} different versions</Badge>
                  )}
                  {found[tool]?.loading && <Spinner />}
                </div>
                {specs.map((g) => (
                  <SpecRow
                    key={g.id}
                    tool={tool}
                    group={g}
                    path={path}
                    several={specs.length > 1}
                    options={optionsFor(tool, g)}
                    choice={chosen(tool, g)}
                    onChoose={(key) => setPicked((p) => ({ ...p, [g.id]: key }))}
                    busy={busy}
                    onPin={onPin}
                    onPickManually={onPickManually}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </Panel>
    </section>
  )
}

const selectCls =
  'no-drag h-6 max-w-64 rounded-md border border-black/10 bg-white px-1.5 font-mono text-xs outline-none focus:border-accent dark:border-white/10 dark:bg-neutral-800'

function SpecRow({
  tool,
  group,
  path,
  several,
  options,
  choice,
  onChoose,
  busy,
  onPin,
  onPickManually
}: {
  tool: string
  group: SpecGroup
  path: string
  several: boolean
  options: ReturnType<typeof groupChoices>
  choice: Choice | null
  onChoose: (key: string) => void
  busy: string | null
  onPin: (key: string, jobs: PinJob[], success: string) => void
  onPickManually: (tool: string) => void
}): ReactNode {
  const { raws, places } = group
  const dirs = uniqueDirs(places)
  const onlyRoot = dirs.length === 1 && dirs[0] === path
  const key = `pin:${group.id}`
  const unmet = choice && choice.key !== 'd:auto' ? places.filter((p) => !satisfies(choice.version, p.raw)) : []
  const job = (dir?: string): PinJob => ({ tool, version: choice!.version, dir, linkId: choice!.linkId })

  return (
    <div className="mt-1.5 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-neutral-500">
          asks for <span className="selectable font-mono">{raws.join(', ')}</span>
        </div>
        <ul className="font-mono text-[11px] text-neutral-500">
          {places.map((p) => (
            <li key={p.file + p.raw} className={cn('truncate', unmet.includes(p) && 'text-amber-700 dark:text-amber-300')}>
              {p.relDir === '.' ? '' : `${p.relDir}/`}
              {p.file.slice(p.dir.length + 1)}
              {unmet.includes(p) && ` — needs ${p.raw}`}
            </li>
          ))}
        </ul>
        {choice && (
          <div className="mt-1 text-[11px] text-neutral-500">
            {choice.kind === 'installed'
              ? 'Already installed in mise.'
              : choice.kind === 'link'
                ? `Links the copy from ${choice.source} into mise. Nothing is downloaded.`
                : choice.key === 'd:auto'
                  ? `Downloads the newest ${choice.version === 'latest' ? 'release' : `${choice.version}.x`} and pins it.`
                  : 'Downloads and installs it.'}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {choice ? (
          <>
            <select className={selectCls} value={choice.key} onChange={(e) => onChoose(e.target.value)} aria-label={`${tool} version`}>
              {options.have.length > 0 && (
                <optgroup label="On this computer">
                  {options.have.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.version} · {c.kind === 'installed' ? 'mise' : `${c.source}, link`}
                      {meetsAll(c.version, raws) ? '' : ' (too old/new)'}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Download">
                {options.download.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.key === 'd:auto' ? `newest ${c.version === 'latest' ? '' : `${c.version}.x `}(auto)` : c.version}
                  </option>
                ))}
              </optgroup>
            </select>
            <div className="flex gap-1.5">
              {several && !onlyRoot && (
                <Button
                  size="sm"
                  loading={busy === `${key}:dirs`}
                  disabled={!!busy}
                  title="Writes a mise.toml in each folder listed"
                  onClick={() =>
                    onPin(
                      `${key}:dirs`,
                      dirs.map((dir) => job(dir)),
                      `Pinned ${tool}@${choice.version} in ${dirs.length === 1 ? '1 folder' : `${dirs.length} folders`}`
                    )
                  }
                >
                  Pin in {dirs.length === 1 ? 'that folder' : 'those folders'}
                </Button>
              )}
              <Button
                size="sm"
                icon={<Pin className="size-3" />}
                loading={busy === key}
                disabled={!!busy}
                title={`Writes ${tool} into the project’s mise.toml`}
                onClick={() => onPin(key, [job()], `Pinned ${tool}@${choice.version}`)}
              >
                Pin to project
              </Button>
            </div>
          </>
        ) : (
          <Button size="sm" onClick={() => onPickManually(tool)}>
            Choose version
          </Button>
        )}
      </div>
    </div>
  )
}

const inputCls =
  'no-drag h-7 rounded-md border border-black/10 bg-white px-2 text-[13px] outline-none focus:border-accent dark:border-white/10 dark:bg-neutral-800 disabled:opacity-50'

/** Pin any runtime from the mise registry at any version; mise installs it if it's missing. */
export function PinForm({
  installed,
  preset,
  busy,
  onPin
}: {
  installed?: Record<string, InstalledVersion[]>
  /** Fills in the tool (bump `nonce` to apply the same tool again) */
  preset?: { tool: string; nonce: number }
  busy: boolean
  onPin: (tool: string, version: string) => void
}): ReactNode {
  const installedTools = useMemo(
    () => Object.keys(installed ?? {}).filter((t) => installed![t].length > 0).sort(),
    [installed]
  )
  const [registry, setRegistry] = useState<string[]>([])
  const [tool, setTool] = useState('')
  const [version, setVersion] = useState('')
  const [remote, setRemote] = useState<{ tool: string; versions: string[]; recommended: RecommendedVersion | null } | null>(null)
  const [loadingVersions, setLoadingVersions] = useState(false)

  useEffect(() => {
    api.registry().then((r) => r.ok && setRegistry(r.data.map((t) => t.name)))
  }, [])

  useEffect(() => {
    if (preset) {
      setTool(preset.tool)
      setVersion('')
    }
  }, [preset])

  const name = tool.trim()
  const known = installedTools.includes(name) || registry.includes(name)

  // Load the tool's released versions once the name matches a known tool.
  useEffect(() => {
    if (!known) return
    let cancelled = false
    const t = setTimeout(async () => {
      setLoadingVersions(true)
      const res = await api.remote(name)
      if (cancelled) return
      setLoadingVersions(false)
      if (!res.ok) return setRemote({ tool: name, versions: [], recommended: null })
      setRemote({ tool: name, versions: res.data.versions, recommended: res.data.recommended })
      setVersion((v) => v || res.data.recommended?.version || installed?.[name]?.[0]?.version || res.data.versions[0] || '')
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [name, known, installed])

  const versions = remote?.tool === name ? remote : null
  const installedVersions = (installed?.[name] ?? []).map((v) => v.version)
  const options = [...new Set([...installedVersions, ...(versions?.versions.slice(0, 300) ?? [])])]
  const toolOptions = [...installedTools, ...registry.filter((r) => !installedTools.includes(r))]

  return (
    <section>
      <SectionHeader title="Pin a version" />
      <Panel className="p-3">
        <div className="flex items-center gap-2">
          <input
            className={cn(inputCls, 'w-40')}
            list="pin-tools"
            placeholder="runtime, e.g. node"
            value={tool}
            onChange={(e) => {
              setTool(e.target.value)
              setVersion('')
            }}
            spellCheck={false}
          />
          <datalist id="pin-tools">
            {toolOptions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <span className="text-neutral-400">@</span>
          <input
            className={cn(inputCls, 'w-44 font-mono')}
            list="pin-versions"
            placeholder={loadingVersions ? 'loading versions…' : 'version, e.g. 22'}
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            spellCheck={false}
          />
          <datalist id="pin-versions">
            {options.map((v) => (
              <option key={v} value={v}>
                {installedVersions.includes(v) ? 'installed' : v === versions?.recommended?.version ? versions.recommended.label : ''}
              </option>
            ))}
          </datalist>
          {loadingVersions && <Spinner />}
          <Button
            variant="primary"
            icon={<Pin className="size-3.5" />}
            loading={busy}
            disabled={!name || !version.trim()}
            onClick={() => onPin(name, version.trim())}
          >
            Pin to Project
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-neutral-500">
          {versions?.recommended && version !== versions.recommended.version ? (
            <>
              Recommended:{' '}
              <button className="font-mono text-accent hover:underline" onClick={() => setVersion(versions.recommended!.version)}>
                {versions.recommended.version}
              </button>{' '}
              ({versions.recommended.label}).{' '}
            </>
          ) : null}
          Writes the exact version into <span className="font-mono">mise.toml</span> and installs it if needed. A partial
          version like <span className="font-mono">22</span> pins the newest 22.x.
        </p>
      </Panel>
    </section>
  )
}
