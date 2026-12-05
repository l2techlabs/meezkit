import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { TOOL_LOGOS, isLightColor } from './toolLogos'

export const cn = (...xs: (string | false | null | undefined)[]): string => xs.filter(Boolean).join(' ')

export function formatBytes(bytes: number): string {
  if (!bytes) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`
}

export function tildify(path: string): string {
  const home = window.meezkit.homeDir
  if (!home || !path.toLowerCase().startsWith(home.toLowerCase())) return path
  const rest = path.slice(home.length)
  return rest === '' || rest[0] === '/' || rest[0] === '\\' ? '~' + rest : path
}

/** "Show in Finder" / "Show in Explorer" / "Show in folder" */
export const REVEAL_LABEL =
  window.meezkit.platform === 'darwin' ? 'Show in Finder' : window.meezkit.platform === 'win32' ? 'Show in Explorer' : 'Show in folder'

export function Spinner({ className }: { className?: string }): ReactNode {
  return <LoaderCircle className={cn('animate-spin', className ?? 'size-3.5')} />
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'destructive'

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}): ReactNode {
  const variants: Record<Variant, string> = {
    primary: 'bg-accent text-white hover:bg-accent-hover shadow-sm border border-black/5',
    secondary:
      'bg-white dark:bg-white/8 border border-black/10 dark:border-white/10 hover:bg-neutral-50 dark:hover:bg-white/12 shadow-xs',
    ghost: 'hover:bg-black/5 dark:hover:bg-white/8',
    danger:
      'text-red-600 dark:text-red-400 border border-red-500/25 hover:bg-red-500/10 bg-white dark:bg-transparent',
    destructive: 'bg-red-600 text-white hover:bg-red-700 shadow-sm border border-black/10'
  }
  return (
    <button
      className={cn(
        'no-drag inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors',
        'disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent',
        size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-3 text-[13px]',
        variants[variant],
        className
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  )
}

type Tone = 'neutral' | 'green' | 'accent' | 'amber' | 'red' | 'blue'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }): ReactNode {
  const tones: Record<Tone, string> = {
    neutral: 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
    green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
    accent: 'bg-accent/12 text-accent dark:text-violet-300',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    red: 'bg-red-500/12 text-red-700 dark:text-red-400',
    blue: 'bg-sky-500/12 text-sky-700 dark:text-sky-400'
  }
  return (
    <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] font-medium', tones[tone])}>
      {children}
    </span>
  )
}

const PALETTE = ['#3776ab', '#cc342d', '#02569b', '#3c873a', '#00add8', '#e76f00', '#8b5cf6', '#db2777', '#0d9488']

/** The tool's logo on its brand color, or a lettered tile when there's no logo. */
export function ToolIcon({ tool, size = 28 }: { tool: string; size?: number }): ReactNode {
  const short = (tool.split(/[:/]/).pop() ?? tool).toLowerCase()
  const logo = TOOL_LOGOS[short]
  if (logo) {
    // Near-black brands get a soft dark tile so they still read in dark mode.
    const bg = logo.hex === '000000' ? '#1f1f23' : `#${logo.hex}`
    const fg = isLightColor(logo.hex) ? '#111' : '#fff'
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-md shadow-sm ring-1 ring-black/5 dark:ring-white/10"
        style={{ width: size, height: size, background: bg }}
        title={logo.title}
      >
        <svg viewBox="0 0 24 24" fill={fg} aria-hidden="true" style={{ width: size * 0.6, height: size * 0.6 }}>
          <path d={logo.path} />
        </svg>
      </span>
    )
  }
  let hash = 0
  for (const c of short) hash = (hash * 31 + c.charCodeAt(0)) | 0
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-white uppercase shadow-sm"
      style={{ width: size, height: size, background: PALETTE[Math.abs(hash) % PALETTE.length], fontSize: size * 0.42 }}
    >
      {short.slice(0, 2)}
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  children
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
}): ReactNode {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-neutral-500">
      {icon && <div className="mb-1 text-neutral-400">{icon}</div>}
      <div className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{title}</div>
      {children && <div className="max-w-sm text-xs leading-relaxed">{children}</div>}
    </div>
  )
}

export function SectionHeader({ title, children }: { title: ReactNode; children?: ReactNode }): ReactNode {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h3 className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{title}</h3>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )
}

export function Panel({ children, className }: { children: ReactNode; className?: string }): ReactNode {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-black/8 bg-white dark:border-white/8 dark:bg-white/[0.03]',
        className
      )}
    >
      {children}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}): ReactNode {
  return (
    <label className="no-drag inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-4 w-7 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-black/15 dark:bg-white/20'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow transition-transform',
            checked && 'translate-x-3'
          )}
        />
      </button>
      {label}
    </label>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  className
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  className?: string
}): ReactNode {
  return (
    <input
      autoFocus={autoFocus}
      data-autofocus={autoFocus || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      className={cn(
        'no-drag h-7 rounded-md border border-black/10 bg-white px-2.5 text-[13px] outline-none placeholder:text-neutral-400',
        'focus:border-accent focus:ring-2 focus:ring-accent/25 dark:border-white/10 dark:bg-white/5',
        className
      )}
    />
  )
}
