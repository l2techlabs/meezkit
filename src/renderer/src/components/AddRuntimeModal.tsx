import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, Plus, X } from 'lucide-react'
import type { RegistryTool } from '@shared/types'
import { api } from '../store'
import { Modal } from './Modal'
import { Badge, Button, SearchInput, Spinner, ToolIcon } from './ui'

const POPULAR = ['node', 'flutter', 'go', 'java', 'rust', 'bun', 'deno', 'dart', 'kotlin', 'php', 'elixir', 'erlang']

export function AddRuntimeModal({
  tracked,
  onAdd,
  onClose
}: {
  tracked: string[]
  onAdd: (tool: string) => void
  onClose: () => void
}): ReactNode {
  const [registry, setRegistry] = useState<RegistryTool[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    api.registry().then((r) => (r.ok ? setRegistry(r.data) : setError(r.error)))
  }, [])

  const results = useMemo(() => {
    if (!registry) return []
    const q = query.trim().toLowerCase()
    if (!q) {
      const popular = POPULAR.map((n) => registry.find((r) => r.name === n)).filter(Boolean) as RegistryTool[]
      return popular
    }
    const scored = registry
      .map((r) => {
        const name = r.name.toLowerCase()
        let score = 0
        if (name === q) score = 100
        else if (r.aliases.some((a) => a.toLowerCase() === q)) score = 90
        else if (name.startsWith(q)) score = 70
        else if (name.includes(q)) score = 50
        else if (r.aliases.some((a) => a.toLowerCase().includes(q))) score = 40
        else if (r.description?.toLowerCase().includes(q)) score = 10
        return { r, score }
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name))
    return scored.slice(0, 80).map((x) => x.r)
  }, [registry, query])

  const custom = query.trim()
  const showCustom =
    custom.length > 0 && /^[A-Za-z0-9][A-Za-z0-9@._:/+-]*$/.test(custom) && !results.some((r) => r.name === custom)

  return (
    <Modal
      onClose={onClose}
      aria-label="Add a runtime"
      className="mx-auto mt-[12vh] mb-auto max-h-[70vh] w-[min(560px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border open:flex dark:bg-neutral-800"
    >
        <div className="flex items-center gap-2 border-b border-black/8 p-3 dark:border-white/8">
          <SearchInput
            autoFocus
            value={query}
            onChange={setQuery}
            placeholder="Search the mise registry (node, flutter, go, java…)"
            className="h-8 flex-1"
          />
          <Button variant="ghost" aria-label="Close" onClick={onClose} icon={<X className="size-4" />} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {!registry && !error && (
            <div className="flex items-center justify-center gap-2 p-8 text-xs text-neutral-400">
              <Spinner /> Loading registry…
            </div>
          )}
          {error && <div className="selectable p-4 text-xs text-red-500">{error}</div>}
          {registry && !query && <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-neutral-500">Popular</div>}
          {results.map((r) => {
            const isTracked = tracked.includes(r.name)
            return (
              <div key={r.name} className="flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-black/4 dark:hover:bg-white/5">
                <ToolIcon tool={r.name} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    {r.backends[0] && <Badge>{r.backends[0].split(':')[0]}</Badge>}
                  </div>
                  {r.description && <div className="truncate text-xs text-neutral-500">{r.description}</div>}
                </div>
                {isTracked ? (
                  <Badge tone="green">
                    <Check className="size-3" /> Tracked
                  </Badge>
                ) : (
                  <Button size="sm" variant="primary" icon={<Plus className="size-3" />} onClick={() => onAdd(r.name)}>
                    Add
                  </Button>
                )}
              </div>
            )
          })}
          {registry && query && results.length === 0 && !showCustom && (
            <div className="p-6 text-center text-xs text-neutral-500">No tools match “{query}”.</div>
          )}
          {showCustom && (
            <div className="flex items-center gap-3 rounded-lg border-t border-black/5 px-2.5 py-2 dark:border-white/5">
              <div className="min-w-0 flex-1 text-xs text-neutral-500">
                Track <span className="font-mono text-neutral-800 dark:text-neutral-200">{custom}</span> directly (e.g.{' '}
                <span className="font-mono">npm:prettier</span>, <span className="font-mono">github:owner/repo</span>)
              </div>
              <Button size="sm" icon={<Plus className="size-3" />} onClick={() => onAdd(custom)}>
                Add custom
              </Button>
            </div>
          )}
        </div>
    </Modal>
  )
}
