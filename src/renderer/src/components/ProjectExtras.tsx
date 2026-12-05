// Project tasks (`mise run`) and environment variables (`[env]` in mise.toml).
import { useState, type FormEvent, type ReactNode } from 'react'
import { Play, Plus, X } from 'lucide-react'
import { api, useApp, useResource } from '../store'
import { useConfirm } from './ConfirmDialog'
import { Badge, Button, Panel, SectionHeader, Spinner, tildify } from './ui'

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

export function ProjectTasks({ path }: { path: string }): ReactNode {
  const { notify } = useApp()
  const tasks = useResource(() => api.projectTasks(path), path)
  const [running, setRunning] = useState<string | null>(null)

  const run = async (name: string): Promise<void> => {
    setRunning(name)
    const res = await api.projectRunTask(path, name)
    setRunning(null)
    if (!res.ok) notify('error', res.error)
    else if (!res.data.ok) notify('error', `${name} failed (exit ${res.data.code}). See Terminal Output.`)
    else notify('success', `${name} finished`)
  }

  const list = tasks.data ?? []
  return (
    <section>
      <SectionHeader title="Tasks" />
      <Panel>
        {tasks.loading && !tasks.data ? (
          <div className="flex items-center gap-2 px-4 py-3 text-xs text-neutral-500">
            <Spinner /> Loading tasks…
          </div>
        ) : tasks.error ? (
          <div className="px-4 py-3 text-xs text-red-500">{tasks.error}</div>
        ) : list.length === 0 ? (
          <div className="px-4 py-3 text-xs text-neutral-500">
            No tasks. Add a <code className="font-mono">[tasks.dev]</code> table with <code className="font-mono">run = "…"</code> to this
            project’s mise.toml and it shows up here.
          </div>
        ) : (
          list.map((t) => (
            <div key={`${t.source}:${t.name}`} className="flex items-center gap-3 border-b border-black/5 px-4 py-2 last:border-b-0 dark:border-white/5">
              <span className="font-mono text-[12.5px] font-medium">{t.name}</span>
              {t.global && <Badge tone="neutral">global</Badge>}
              <span className="min-w-0 flex-1 truncate text-[11px] text-neutral-500" title={t.source}>
                {t.description || tildify(t.source)}
              </span>
              <Button size="sm" icon={<Play className="size-3" />} loading={running === t.name} disabled={!!running} onClick={() => run(t.name)}>
                Run
              </Button>
            </div>
          ))
        )}
      </Panel>
    </section>
  )
}

export function ProjectEnvSection({ path }: { path: string }): ReactNode {
  const { notify } = useApp()
  const confirm = useConfirm()
  const env = useResource(() => api.projectEnv(path), path)
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!KEY_RE.test(key)) return notify('error', 'Variable names use letters, digits and _ and can’t start with a digit.')
    setBusy(true)
    const res = await api.projectEnvSet(path, key, value)
    setBusy(false)
    if (!res.ok) return notify('error', res.error)
    setKey('')
    setValue('')
    await env.reload()
  }

  const remove = async (k: string): Promise<void> => {
    const ok = await confirm({ title: `Remove ${k}?`, message: 'It’s deleted from the project’s config file:', detail: env.data?.file ?? '', confirmLabel: 'Remove', tone: 'danger' })
    if (!ok) return
    const res = await api.projectEnvUnset(path, k)
    if (!res.ok) notify('error', res.error)
    await env.reload()
  }

  const vars = env.data?.vars ?? []
  const input =
    'no-drag h-7 rounded-md border border-black/10 bg-white px-2 font-mono text-xs dark:border-white/10 dark:bg-white/5 focus-visible:outline-2 focus-visible:outline-accent'
  return (
    <section>
      <SectionHeader title="Environment variables">
        {env.data?.file && <span className="font-mono text-[11px] text-neutral-500">{tildify(env.data.file)}</span>}
      </SectionHeader>
      <Panel>
        {vars.map((v) => (
          <div key={v.key} className="flex items-center gap-3 border-b border-black/5 px-4 py-2 dark:border-white/5">
            <span className="w-48 truncate font-mono text-[12px] font-medium">{v.key}</span>
            <span className="selectable min-w-0 flex-1 truncate font-mono text-[12px] text-neutral-600 dark:text-neutral-300">{v.value}</span>
            <button
              onClick={() => remove(v.key)}
              title="Remove"
              aria-label={`Remove ${v.key}`}
              className="no-drag rounded p-1 text-neutral-400 hover:bg-black/8 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        <form onSubmit={add} className="flex items-center gap-2 px-4 py-2.5">
          <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="NAME" aria-label="Variable name" className={`${input} w-48`} />
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="value" aria-label="Value" className={`${input} min-w-0 flex-1`} />
          <Button size="sm" type="submit" icon={<Plus className="size-3" />} loading={busy} disabled={!key}>
            Add
          </Button>
        </form>
        <div className="border-t border-black/5 px-4 py-2 text-[11px] text-neutral-500 dark:border-white/5">
          Set in the project’s mise config with <code className="font-mono">mise set</code>, so they load in your terminal when mise is activated.
          Don’t store secrets in files you commit.
        </div>
      </Panel>
    </section>
  )
}
