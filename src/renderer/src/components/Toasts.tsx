import type { ReactNode } from 'react'
import { CircleCheck, CircleX, Info, X } from 'lucide-react'
import { useApp } from '../store'
import { cn } from './ui'

export function Toasts(): ReactNode {
  const { toasts, dismissToast } = useApp()
  return (
    <div className="pointer-events-none fixed top-14 right-4 z-50 flex w-80 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex items-start gap-2 rounded-lg border bg-white/95 px-3 py-2.5 text-xs shadow-lg backdrop-blur dark:bg-neutral-800/95',
            t.tone === 'error' ? 'border-red-500/30' : 'border-black/10 dark:border-white/10'
          )}
        >
          {t.tone === 'success' && <CircleCheck className="size-4 shrink-0 text-emerald-500" />}
          {t.tone === 'error' && <CircleX className="size-4 shrink-0 text-red-500" />}
          {t.tone === 'info' && <Info className="size-4 shrink-0 text-sky-500" />}
          <div className="selectable min-w-0 flex-1 leading-relaxed break-words whitespace-pre-wrap">
            {t.message}
            {t.detail && (
              <details className="mt-1 text-[11px] text-neutral-500">
                <summary className="cursor-pointer select-none">Details</summary>
                <pre className="mt-1 max-h-32 overflow-auto font-mono text-[10.5px] whitespace-pre-wrap">{t.detail}</pre>
              </details>
            )}
          </div>
          <button onClick={() => dismissToast(t.id)} className="text-neutral-400 hover:text-neutral-600">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
