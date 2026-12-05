import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, CircleCheck, CircleX, Square, Terminal, Trash2 } from 'lucide-react'
import { api, useApp } from '../store'
import { Button, Spinner, cn } from './ui'

export function LogDrawer(): ReactNode {
  const { jobs, drawerOpen, setDrawerOpen, clearJobs } = useApp()
  const [selected, setSelected] = useState<string | null>(null)
  const scrollRef = useRef<HTMLPreElement>(null)
  const stickToBottom = useRef(true)

  // Follow the newest job automatically.
  const latest = jobs[jobs.length - 1]
  const latestId = latest?.id
  useEffect(() => {
    if (latestId) setSelected(latestId)
  }, [latestId])

  const job = jobs.find((j) => j.id === selected) ?? latest
  const running = jobs.filter((j) => j.status === 'running')

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [job?.output, drawerOpen])

  return (
    <div
      className={cn(
        'flex shrink-0 flex-col border-t border-black/10 bg-neutral-50 transition-[height] duration-200 dark:border-white/10 dark:bg-neutral-950',
        drawerOpen ? 'h-64' : 'h-8'
      )}
    >
      <div className="flex h-8 shrink-0 items-center gap-2 px-3 text-xs">
        <button
          onClick={() => setDrawerOpen(!drawerOpen)}
          className="flex items-center gap-1.5 font-medium text-neutral-600 dark:text-neutral-300"
        >
          <Terminal className="size-3.5" />
          Terminal Output
          {drawerOpen ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
        </button>
        {running.length > 0 && (
          <span className="flex items-center gap-1.5 text-accent dark:text-violet-300">
            <Spinner className="size-3" />
            {running.length === 1 ? running[0].label : `${running.length} tasks running`}
          </span>
        )}
        {drawerOpen && jobs.length > 0 && (
          <div className="ml-2 flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {jobs
              .slice()
              .reverse()
              .map((j) => (
                <button
                  key={j.id}
                  onClick={() => setSelected(j.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px]',
                    j.id === job?.id ? 'bg-black/8 dark:bg-white/12' : 'text-neutral-500 hover:bg-black/4 dark:hover:bg-white/6'
                  )}
                >
                  {j.status === 'running' && <Spinner className="size-3" />}
                  {j.status === 'ok' && <CircleCheck className="size-3 text-emerald-500" />}
                  {j.status === 'failed' && <CircleX className="size-3 text-red-500" />}
                  {j.label}
                </button>
              ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1">
          {drawerOpen && job?.status === 'running' && (
            <Button size="sm" variant="ghost" icon={<Square className="size-3" />} onClick={() => api.cancelJob(job.id)}>
              Cancel
            </Button>
          )}
          {drawerOpen && jobs.length > 0 && (
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3" />} onClick={clearJobs}>
              Clear
            </Button>
          )}
        </div>
      </div>
      {drawerOpen && (
        <pre
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          }}
          className="selectable min-h-0 flex-1 overflow-auto px-4 pb-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-neutral-700 dark:text-neutral-300"
        >
          {job ? (
            <>
              <span className="text-accent dark:text-violet-300">$ {job.command}</span>
              {'\n'}
              {job.output}
              {job.status !== 'running' && (
                <span className={job.status === 'ok' ? 'text-emerald-600' : 'text-red-500'}>
                  {'\n'}
                  {job.status === 'ok' ? '✓ Finished successfully' : `✗ Exited with code ${job.code ?? 'unknown'}`}
                </span>
              )}
            </>
          ) : (
            <span className="text-neutral-400">Output from installs and other mise commands will stream here.</span>
          )}
        </pre>
      )}
    </div>
  )
}
