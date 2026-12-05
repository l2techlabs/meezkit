import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Archive, BrainCircuit, Boxes, Code, Container, Disc, Hammer, Layers, PackageOpen, ScrollText, Smartphone, type LucideIcon } from 'lucide-react'
import type { CleanCategory } from '@shared/types'
import { TOOL_LOGOS } from '../toolLogos'
import { ToolIcon, cn } from '../ui'

export const CATEGORY_META: Record<CleanCategory, { label: string; icon: LucideIcon; blurb: string }> = {
  caches: { label: 'Package caches', icon: Archive, blurb: 'npm, pnpm, Yarn, Bun, pip, uv, Conda, Homebrew, Gradle, Cargo, Go, NuGet, CocoaPods…' },
  artifacts: { label: 'Stale build folders', icon: PackageOpen, blurb: 'node_modules, .venv, target, build… in projects you haven’t touched lately' },
  mise: { label: 'mise leftovers', icon: Layers, blurb: 'Tool versions no config uses, and mise’s download cache' },
  xcode: { label: 'Xcode', icon: Hammer, blurb: 'DerivedData, device support files, unavailable simulators' },
  android: { label: 'Android & Gradle', icon: Smartphone, blurb: 'Unused system images, emulator snapshots, old Gradle versions' },
  docker: { label: 'Docker', icon: Container, blurb: 'Build cache, unused images, stopped containers' },
  ide: { label: 'IDE caches', icon: Code, blurb: 'JetBrains IDEs, Android Studio, VS Code, Cursor' },
  downloads: { label: 'Models & test browsers', icon: BrainCircuit, blurb: 'Hugging Face, Ollama, LM Studio, Playwright, Puppeteer, Cypress' },
  installers: { label: 'Installers', icon: Disc, blurb: 'Leftover .dmg, .pkg, .xip, .msi, .deb… files in Downloads and Desktop' },
  logs: { label: 'Logs & crash reports', icon: ScrollText, blurb: 'App logs, crash reports and simulator logs' },
  legacy: { label: 'Old runtimes', icon: Boxes, blurb: 'Python, Node, Ruby, Java… installed outside mise' }
}

/** Categories that exist on this OS, in display order. */
export const categoriesFor = (platform: string): CleanCategory[] =>
  (Object.keys(CATEGORY_META) as CleanCategory[]).filter((c) => c !== 'xcode' || platform === 'darwin')

/** A brand logo when we have one, otherwise the category's icon on a neutral tile. */
export function ItemIcon({ icon, category, size = 26 }: { icon: string; category: CleanCategory; size?: number }): ReactNode {
  if (TOOL_LOGOS[icon.toLowerCase()]) return <ToolIcon tool={icon} size={size} />
  const Icon = CATEGORY_META[category].icon
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-200 text-neutral-600 ring-1 ring-black/5 dark:bg-white/10 dark:text-neutral-300 dark:ring-white/10"
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  )
}

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Animates a number toward `target` (eased), so totals count up instead of jumping. */
export function useCountUp(target: number, ms = 500): number {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    if (reducedMotion()) {
      from.current = target
      setValue(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = (t: number): void => {
      const k = Math.min(1, (t - start) / ms)
      const v = a + (target - a) * (1 - Math.pow(1 - k, 3))
      from.current = v
      setValue(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return value
}

/**
 * The big circular gauge. `progress` null spins (scanning); a number 0–1 fills
 * the ring (cleaning); `done` turns it solid green.
 */
export function Ring({
  progress,
  done,
  size = 232,
  children
}: {
  progress: number | null
  done?: boolean
  size?: number
  children: ReactNode
}): ReactNode {
  const id = 'ring' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const C = 2 * Math.PI * 44
  const spinning = progress === null && !done
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div
        className={cn(
          'absolute inset-6 rounded-full blur-2xl transition-colors duration-700',
          done ? 'bg-emerald-500/25' : 'bg-accent/30',
          spinning && 'motion-safe:animate-pulse'
        )}
      />
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={done ? '#10b981' : '#a78bfa'} />
            <stop offset="100%" stopColor={done ? '#34d399' : '#6d5dfc'} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="44" fill="none" strokeWidth="5" className="stroke-black/8 dark:stroke-white/8" />
        {!spinning && (done || (progress ?? 0) > 0) && (
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={`${(done ? 1 : (progress ?? 0)) * C} ${C}`}
            className="transition-[stroke-dasharray] duration-500 ease-out"
          />
        )}
      </svg>
      {spinning && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 motion-safe:animate-spin" style={{ animationDuration: '1.6s' }}>
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={`${C * 0.28} ${C}`}
          />
        </svg>
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}
