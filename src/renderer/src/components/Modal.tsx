import { useEffect, useRef, type AriaAttributes, type ReactNode } from 'react'
import { cn } from './ui'

/**
 * A modal built on <dialog>.showModal(): focus moves inside (to the element
 * marked `data-autofocus`, else the first focusable one), Tab stays inside, Esc and clicking the dimmed backdrop
 * close it, and focus returns to whatever opened it. Render it only while open.
 */
export function Modal({
  onClose,
  className,
  children,
  ...aria
}: {
  onClose: () => void
  className?: string
  children: ReactNode
} & Pick<AriaAttributes, 'aria-label' | 'aria-labelledby'>): ReactNode {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    // showModal() focuses the first focusable element; prefer the one marked data-autofocus.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])

  return (
    <dialog
      ref={ref}
      {...aria}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        'border-black/10 bg-white p-0 text-neutral-900 shadow-2xl dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-100',
        className
      )}
    >
      {children}
    </dialog>
  )
}
