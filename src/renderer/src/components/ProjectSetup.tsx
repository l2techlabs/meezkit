// Projects page: runtimes found in the project's own files, and the "pin any version" form.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pin, ScanSearch, Sparkles, TriangleAlert } from 'lucide-react'
import type { DetectedVersion, InstalledVersion, ProjectTool, RecommendedVersion } from '@shared/types'
import { satisfies } from '@shared/versions'
import { api } from '../store'
import { useConfirm } from './ConfirmDialog'
import {
  describePlan,
  findDrift,
  autoLabel,
  groupChoices,
  groupDetected,
  loadLinkChoices,
  meetsAll,
  setupPlan,
  uniqueDirs,
  type Choice,
  type PinJob,
  type SpecGroup,
  type ToolChoices
} from './projectPlan'
import { Badge, Button, Panel, SectionHeader, Spinner, ToolIcon, cn } from './ui'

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
  const confirm = useConfirm()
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
      Promise.all([loadLinkChoices(tool), api.remote(tool)]).then(([link, rem]) => {
        if (cancelled) return
        setFound((f) => ({ ...f, [tool]: { link, remote: rem.ok ? rem.data.versions : [], loading: false } }))
      })
    }
    return () => {
      cancelled = true
    }
  }, [toolNames])

  const optionsFor = (tool: string, g: SpecGroup): ReturnType<typeof groupChoices> =>
    groupChoices(tool, g, (installed?.[tool] ?? []).map((v) => v.version), found[tool], pinned.get(tool))
  const chosen = (tool: string, g: SpecGroup): Choice | null => {
    const o = optionsFor(tool, g)
    return [...o.have, ...o.download].find((c) => c.key === picked[g.id]) ?? o.fallback
  }
  const plan = setupPlan(groups, (g) => chosen(g.places[0].tool, g), pinned)
  const drift = findDrift(detected ?? [], tools)

  const setUpAll = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Set up mise for this project?',
      message: 'MeezKit will write these versions. Anything not on this computer yet is downloaded.',
      detail: describePlan(plan, path),
      confirmLabel: plan.length === 1 ? 'Write 1 pin' : `Write ${plan.length} pins`
    })
    if (ok) onPin('setup', plan, `Set up mise with ${plan.length === 1 ? '1 pin' : `${plan.length} pins`}`)
  }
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
            onClick={setUpAll}
          >
            Set up all
          </Button>
        )}
      </SectionHeader>
      {drift.length > 0 && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <div>
            {drift.map((d) => (
              <div key={d.tool}>
                <b>
                  {d.tool} {d.pinned}
                </b>{' '}
                is pinned, but{' '}
                {d.unmet
                  .map((u) => `${u.relDir === '.' ? '' : `${u.relDir}/`}${u.file.slice(u.dir.length + 1)} needs ${u.raw}`)
                  .join('; ')}
                . Pick a newer version below and pin it, or use Set up all.
              </div>
            ))}
          </div>
        </div>
      )}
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
                    <Badge tone={drift.some((d) => d.tool === tool) ? 'amber' : 'green'}>Pinned {pinned.get(tool)}</Badge>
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
                    pinned={pinned.get(tool)}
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
  pinned,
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
  /** The version already pinned in the project's mise.toml */
  pinned?: string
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
  const job = (dir?: string): PinJob => ({
    tool,
    version: choice!.version,
    dir,
    linkId: choice!.linkId,
    source: choice!.source,
    auto: choice!.key === 'd:auto'
  })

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
                  ? `Downloads ${autoLabel(choice.version).replace(/^newest/, 'the newest')} and pins it.`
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
                    {c.key === 'd:auto' ? `${autoLabel(c.version)} (auto)` : c.version}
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
                title={`Writes ${tool} into the project’s mise.toml`}
                disabled={!!busy || choice.version === pinned}
                onClick={() => onPin(key, [job()], `Pinned ${tool}@${choice.version}`)}
              >
                {choice.version === pinned ? 'Pinned' : 'Pin to project'}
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
