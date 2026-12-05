import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button, tildify } from './ui'

export interface ConfirmOptions {
  title: string
  /** Main explanation */
  message: ReactNode
  /** A path or command, shown in a monospace box */
  detail?: string
  /** Optional extra warning, shown highlighted */
  warning?: string
  confirmLabel: string
  /** "danger" for removals that can't be undone */
  tone?: 'danger' | 'default'
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<Confirm | null>(null)

/**
 * Promise-based confirmation dialog built on <dialog>.showModal(): focus moves
 * into the dialog, Tab stays inside it, Esc cancels, and focus returns to the
 * button that opened it.
 */
export function ConfirmProvider({ children }: { children: ReactNode }): ReactNode {
  const [request, setRequest] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const confirm = useCallback<Confirm>((options) => new Promise((resolve) => setRequest({ ...options, resolve })), [])

  useEffect(() => {
    if (request && !dialogRef.current?.open) dialogRef.current?.showModal()
  }, [request])

  const finish = (ok: boolean): void => {
    request?.resolve(ok)
    dialogRef.current?.close()
    setRequest(null)
  }

  const danger = request?.tone === 'danger'

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <dialog
          ref={dialogRef}
          aria-labelledby="confirm-title"
          onCancel={(e) => {
            e.preventDefault()
            finish(false)
          }}
          // Clicking the dimmed backdrop (the dialog element itself, outside the panel) cancels.
          onClick={(e) => e.target === dialogRef.current && finish(false)}
          className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-xl border border-black/10 bg-white p-0 text-neutral-900 shadow-2xl dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-100"
        >
          <form
            method="dialog"
            className="p-5"
            onSubmit={(e) => {
              e.preventDefault()
              finish(true)
            }}
          >
            <div className="flex gap-3">
              {danger && (
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-red-500/12 text-red-600 dark:text-red-400">
                  <TriangleAlert className="size-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 id="confirm-title" className="text-[14px] font-semibold">
                  {request.title}
                </h2>
                <div className="mt-1.5 text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">{request.message}</div>
                {request.detail && (
                  <div className="selectable mt-3 rounded-md bg-black/5 px-2.5 py-1.5 max-h-60 overflow-y-auto font-mono text-[11.5px] break-all whitespace-pre-wrap text-neutral-700 dark:bg-white/8 dark:text-neutral-300">
                    {tildify(request.detail)}
                  </div>
                )}
                {request.warning && (
                  <p className="mt-3 rounded-md bg-amber-500/12 px-2.5 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                    {request.warning}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              {/* Cancel is focused first, so Enter never removes something by accident. */}
              <Button type="button" autoFocus onClick={() => finish(false)}>
                Cancel
              </Button>
              <Button type="submit" variant={danger ? 'destructive' : 'primary'}>
                {request.confirmLabel}
              </Button>
            </div>
          </form>
        </dialog>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return confirm
}
