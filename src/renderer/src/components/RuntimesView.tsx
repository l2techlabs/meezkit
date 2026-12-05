import { useState, type ReactNode } from 'react'
import { Plus, X, Boxes } from 'lucide-react'
import { api, useApp, useResource } from '../store'
import { AddRuntimeModal } from './AddRuntimeModal'
import { useConfirm } from './ConfirmDialog'
import { Button, EmptyState, Spinner, ToolIcon, cn } from './ui'
import { ToolDetail } from './runtime/ToolDetail'


export function RuntimesView(): ReactNode {
  const { notify } = useApp()
  const confirm = useConfirm()
  const tracked = useResource(() => api.trackedTools(), 'tracked')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const tools = tracked.data ?? []
  const current = selected && tools.includes(selected) ? selected : tools[0]

  const removeTool = async (tool: string): Promise<void> => {
    const ok = await confirm({
      title: `Stop tracking ${tool}?`,
      message: 'This only removes it from the MeezKit sidebar. Installed versions are kept.',
      confirmLabel: 'Stop tracking'
    })
    if (!ok) return
    const res = await api.removeTool(tool)
    if (res.ok) {
      await tracked.reload()
      if (current === tool) setSelected(null)
    } else notify('error', res.error)
  }

  const addTool = async (tool: string): Promise<void> => {
    const res = await api.addTool(tool)
    if (!res.ok) return notify('error', res.error)
    await tracked.reload()
    setSelected(tool)
    setAdding(false)
  }

  return (
    <div className="flex h-full">
      <div className="flex w-52 shrink-0 flex-col border-r border-black/8 dark:border-white/8">
        <div className="flex-1 overflow-y-auto p-2">
          {tracked.loading && !tracked.data && (
            <div className="flex justify-center p-4 text-neutral-400">
              <Spinner />
            </div>
          )}
          {tracked.error && <div className="p-2 text-xs text-red-500">{tracked.error}</div>}
          {tools.map((tool) => (
            <div
              key={tool}
              onClick={() => setSelected(tool)}
              className={cn(
                'group flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5',
                tool === current ? 'bg-accent/10 dark:bg-accent/20' : 'hover:bg-black/4 dark:hover:bg-white/5'
              )}
            >
              <ToolIcon tool={tool} size={22} />
              <span className={cn('min-w-0 flex-1 truncate', tool === current && 'font-medium')}>{tool}</span>
              <button
                title="Stop tracking"
                onClick={(e) => {
                  e.stopPropagation()
                  removeTool(tool)
                }}
                className="invisible rounded p-0.5 text-neutral-400 group-hover:visible hover:bg-black/8 hover:text-neutral-700 dark:hover:bg-white/10"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="border-t border-black/8 p-2 dark:border-white/8">
          <Button className="w-full" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>
            Add Runtime
          </Button>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {current ? (
          <ToolDetail key={current} tool={current} />
        ) : (
          !tracked.loading && (
            <EmptyState icon={<Boxes className="size-8" />} title="No runtimes tracked">
              Click <b>Add Runtime</b> to start managing Python, Ruby, Node, Flutter, Go and more.
            </EmptyState>
          )
        )}
      </div>

      {adding && <AddRuntimeModal tracked={tools} onAdd={addTool} onClose={() => setAdding(false)} />}
    </div>
  )
}

