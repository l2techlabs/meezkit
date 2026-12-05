// Projects page: point VS Code and Android Studio at the runtimes pinned for the project.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CircleCheck, Code2, Copy, TriangleAlert } from 'lucide-react'
import type { IdeSetting } from '@shared/types'
import { api, useApp } from '../store'
import { Badge, Button, Panel, SectionHeader, Spinner, tildify } from './ui'

const idOf = (s: IdeSetting): string => `${s.file}#${s.key}`

/** Reloads whenever `version` changes (bump it after pinning). */
export function IdeSection({ path, version }: { path: string; version: number }): ReactNode {
  const { notify } = useApp()
  const [settings, setSettings] = useState<IdeSetting[] | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await api.projectIde(path)
    setSettings(res.ok ? res.data : [])
  }, [path])
  useEffect(() => {
    load()
  }, [load, version])

  if (!settings || settings.length === 0) return null
  const todo = settings.filter((s) => !s.done && !s.blocked)

  const apply = async (list: IdeSetting[]): Promise<void> => {
    setBusy(true)
    const res = await api.projectIdeApply(path, list.map(idOf))
    setBusy(false)
    if (!res.ok) return notify('error', res.error)
    setSettings(res.data)
    notify('success', list.length === 1 ? 'Updated 1 editor setting' : `Updated ${list.length} editor settings`)
  }

  return (
    <section>
      <SectionHeader title="Editor setup">
        {todo.length > 0 && (
          <Button size="sm" variant="primary" icon={<Code2 className="size-3" />} loading={busy} onClick={() => apply(todo)}>
            Update all
          </Button>
        )}
      </SectionHeader>
      <Panel>
        {settings.map((s) => (
          <div key={idOf(s)} className="flex items-start gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.editor}</span>
                <span className="font-mono text-[11px] text-neutral-500">
                  {s.file} · {s.key}
                </span>
                {s.done && <Badge tone="green">Up to date</Badge>}
                {s.tracked && !s.done && <Badge tone="amber">Committed to git</Badge>}
              </div>
              <div className="selectable truncate font-mono text-[11px] text-neutral-500" title={s.value}>
                {s.current !== undefined && !s.done && <span className="line-through opacity-70">{tildify(s.current)}</span>}
                {s.current !== undefined && !s.done && ' → '}
                {s.value.startsWith('/') || /^[A-Z]:\\/i.test(s.value) ? tildify(s.value) : s.value}
              </div>
              {s.blocked && (
                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                  <TriangleAlert className="size-3" /> {s.blocked}. Copy the value and add it yourself.
                </div>
              )}
              {s.tracked && !s.done && (
                <div className="mt-0.5 text-[11px] text-neutral-500">
                  This path is specific to your computer. Teammates get it too if you commit the change.
                </div>
              )}
            </div>
            {s.done ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-600" />
            ) : s.blocked ? (
              <Button
                size="sm"
                icon={<Copy className="size-3" />}
                onClick={() => navigator.clipboard.writeText(`"${s.key}": ${s.value.startsWith('{') ? s.value : JSON.stringify(s.value)}`)}
              >
                Copy
              </Button>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => apply([s])}>
                {s.current === undefined ? 'Add' : 'Update'}
              </Button>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex justify-center p-2">
            <Spinner />
          </div>
        )}
      </Panel>
    </section>
  )
}
