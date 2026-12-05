import type { ReactNode } from 'react'
import { ExternalLink, Globe, ShieldCheck, X } from 'lucide-react'
import { api } from '../store'
import { Modal } from './Modal'
import { Button } from './ui'
import appIcon from '../assets/icon.png'

/** What MeezKit talks to over the network, and why. Shown so users can see there's no tracking. */
const SERVICES: [string, string][] = [
  ['mise and its tool sources', 'Version lists and downloads when you browse or install runtimes (python.org, nodejs.org, GitHub and others, chosen by mise).'],
  ['GitHub', 'MeezKit update checks and downloads, and release notes for tools published on GitHub.'],
  ['endoflife.date', 'Support status and end-of-life dates for each release line.'],
  ['nodejs.org', 'Node LTS names and bundled npm versions.'],
  ['flutter.dev', 'Which Flutter version is on the stable channel, and its release notes.']
]

export function AboutDialog({ onClose }: { onClose: () => void }): ReactNode {
  const link = (href: string, label: string): ReactNode => (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline dark:text-violet-300">
      {label} <ExternalLink className="size-3" />
    </a>
  )
  return (
    <Modal
      onClose={onClose}
      aria-labelledby="about-title"
      className="m-auto max-h-[85vh] w-[min(480px,calc(100vw-2rem))] overflow-y-auto rounded-xl border dark:bg-neutral-800"
    >
      <div className="p-6">
        <div className="flex items-start gap-4">
          <img src={appIcon} alt="" className="size-14" draggable={false} />
          <div className="min-w-0 flex-1">
            <h2 id="about-title" className="text-lg font-semibold tracking-tight">
              MeezKit {api.appVersion}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Developer disk cleaner and runtime manager, powered by mise. MIT licensed · © 2026 l2techlabs</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {link('https://l2techlabs.github.io/meezkit/', 'Website')}
              {link('https://github.com/l2techlabs/meezkit', 'GitHub')}
              {link('https://github.com/l2techlabs/meezkit/issues/new/choose', 'Report a problem')}
            </div>
          </div>
          <Button variant="ghost" data-autofocus aria-label="Close" onClick={onClose} icon={<X className="size-4" />} />
        </div>

        <div className="mt-6 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="size-3.5" /> Privacy
          </div>
          No analytics, no tracking, no account. Nothing about you or your projects is sent anywhere. Your settings stay on
          this computer.
        </div>

        <h3 className="mt-5 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">
          <Globe className="size-3.5" /> What MeezKit connects to
        </h3>
        <ul className="space-y-2 text-xs leading-relaxed">
          {SERVICES.map(([name, why]) => (
            <li key={name}>
              <span className="font-medium">{name}</span>
              <span className="block text-neutral-500 dark:text-neutral-400">{why}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11px] leading-relaxed text-neutral-500">
          Offline, MeezKit still shows and manages what’s installed. Version lists, release notes and update checks come back
          when you’re online again.
        </p>
      </div>
    </Modal>
  )
}
