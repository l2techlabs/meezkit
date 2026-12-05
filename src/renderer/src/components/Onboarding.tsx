import { useState, type ReactNode } from 'react'
import { CircleAlert, Download, RotateCw, SquareTerminal, X } from 'lucide-react'
import type { SetupStatus, ShellConfigResult } from '@shared/types'
import { api, useApp } from '../store'
import { Button, Spinner, cn } from './ui'
import appIcon from '../assets/icon.png'

const DISMISS_KEY = 'meezkit.shellBannerDismissed'

export function isShellBannerDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

function rememberDismiss(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // Storage unavailable: the banner just comes back next launch.
  }
}

export const needsShellSetup = (s: SetupStatus): boolean => s.miseInstalled && s.integrations.some((i) => !i.configured)

/** "A", "A and B", "A, B and C" */
const joinLabels = (labels: string[]): string => {
  const xs = [...new Set(labels)] // e.g. bash on macOS uses ~/.bash_profile for both
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

const TERMINALS = api.platform === 'win32' ? 'PowerShell, terminals and VS Code' : 'terminals and VS Code'

function describeShellResult(r: ShellConfigResult): string {
  return r.changed.length
    ? `Updated ${joinLabels(r.changed)}. Restart any open ${TERMINALS} windows to pick up mise.`
    : 'Your shell was already set up for mise.'
}

/** Runs the shell configuration and reports the outcome as a toast. Returns true on success. */
function useConfigureShell(): { configure: () => Promise<boolean>; busy: boolean } {
  const { notify } = useApp()
  const [busy, setBusy] = useState(false)
  const configure = async (): Promise<boolean> => {
    setBusy(true)
    const res = await api.configureShell()
    setBusy(false)
    if (!res.ok) {
      notify('error', `Couldn't update your shell files: ${res.error}`)
      return false
    }
    notify('success', describeShellResult(res.data))
    return true
  }
  return { configure, busy }
}

// ---------------------------------------------------------------------------
// Full-screen welcome shown when mise isn't installed
// ---------------------------------------------------------------------------

type Phase = 'idle' | 'installing' | 'configuring' | 'failed'

export function WelcomeSetup({ setup, onDone }: { setup: SetupStatus; onDone: () => Promise<void> }): ReactNode {
  const { notify } = useApp()
  const { configure } = useConfigureShell()
  const [alsoConfigure, setAlsoConfigure] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const machine = setup.platform === 'darwin' ? 'Mac' : 'computer'
  const howInstalled: Record<SetupStatus['installMethod'], ReactNode> = {
    homebrew: (
      <>
        Installs with Homebrew: <code className="font-mono">brew install mise</code>
      </>
    ),
    script: (
      <>
        Installs with the official script from <code className="font-mono">mise.run</code> into{' '}
        <code className="font-mono">~/.local/bin</code>
      </>
    ),
    winget: (
      <>
        Installs with winget: <code className="font-mono">winget install jdx.mise</code>
      </>
    ),
    scoop: (
      <>
        Installs with Scoop: <code className="font-mono">scoop install mise</code>
      </>
    ),
    manual: (
      <>
        No supported installer was found here. See{' '}
        <a href="https://mise.jdx.dev/getting-started.html" target="_blank" rel="noreferrer" className="text-accent underline">
          mise’s install guide
        </a>
        , then click “check again”.
      </>
    )
  }

  const install = async (): Promise<void> => {
    setError(null)
    setPhase('installing')
    const res = await api.installMise()
    const failure = !res.ok
      ? res.error
      : !res.data.ok
        ? `The installer exited with code ${res.data.code ?? 'unknown'}. See Terminal Output below for details.`
        : null
    if (failure) {
      setError(failure)
      setPhase('failed')
      return
    }
    const after = await api.checkSetup()
    if (!after.miseInstalled) {
      setError('The installer finished, but MeezKit still can’t find mise. See Terminal Output below for details.')
      setPhase('failed')
      return
    }
    notify('success', `mise ${after.miseVersion ?? ''} is installed.`)
    if (alsoConfigure) {
      setPhase('configuring')
      await configure()
    }
    await onDone()
  }

  const recheck = async (): Promise<void> => {
    setChecking(true)
    await onDone()
    setChecking(false)
  }

  const busy = phase === 'installing' || phase === 'configuring'

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-8">
      <div className="w-full max-w-lg">
        <div className="flex flex-col items-center text-center">
          <img src={appIcon} alt="" className="size-20 drop-shadow-lg" draggable={false} />
          <h2 className="mt-4 text-xl font-semibold tracking-tight">Welcome to MeezKit</h2>
          <p className="mt-2 max-w-md text-[13px] leading-relaxed text-neutral-500 dark:text-neutral-400">
            MeezKit uses <b className="text-neutral-700 dark:text-neutral-200">mise</b> to install and switch your language
            runtimes. It isn’t installed on this {machine} yet — MeezKit can set it up for you, no terminal needed.
          </p>
        </div>

        <div className="mt-6 rounded-xl border border-black/8 bg-neutral-50 p-5 dark:border-white/8 dark:bg-white/[0.03]">
          <Button
            variant="primary"
            className="h-10 w-full text-[14px]"
            loading={busy}
            icon={<Download className="size-4" />}
            onClick={install}
            disabled={busy || setup.installMethod === 'manual'}
          >
            {phase === 'installing'
              ? 'Installing mise…'
              : phase === 'configuring'
                ? 'Setting up Terminal & IDE…'
                : phase === 'failed'
                  ? 'Try Again'
                  : '1-Click Install mise'}
          </Button>
          <p className="mt-2 text-center text-[11px] text-neutral-500">
            {howInstalled[setup.installMethod]}
          </p>

          <label
            className={cn(
              'mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-black/8 bg-white p-3 dark:border-white/8 dark:bg-white/[0.03]',
              busy && 'pointer-events-none opacity-60'
            )}
          >
            <input
              type="checkbox"
              checked={alsoConfigure}
              onChange={(e) => setAlsoConfigure(e.target.checked)}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <span className="text-xs leading-relaxed">
              <span className="font-medium">Also set up Terminal &amp; IDE integration</span>
              <span className="block text-neutral-500">
                Adds mise to {joinLabels(setup.integrations.map((i) => i.label))} so installed runtimes work in{' '}
                {TERMINALS}.
              </span>
            </span>
          </label>

          {error && (
            <div className="selectable mt-4 flex gap-2 rounded-lg border border-red-500/25 bg-red-500/8 p-3 text-xs text-red-600 dark:text-red-400">
              <CircleAlert className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {busy && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-neutral-500">
              <Spinner className="size-3" /> Live progress is shown in Terminal Output below.
            </p>
          )}
        </div>

        <div className="mt-4 text-center">
          <Button size="sm" variant="ghost" icon={<RotateCw className="size-3" />} loading={checking} onClick={recheck} disabled={busy}>
            I installed it myself — check again
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Banner shown when mise is installed but the shell isn't wired up
// ---------------------------------------------------------------------------

export function ShellSetupBanner({
  setup,
  onDone,
  onDismiss
}: {
  setup: SetupStatus
  onDone: () => Promise<void>
  onDismiss: () => void
}): ReactNode {
  const { configure, busy } = useConfigureShell()
  const missing = joinLabels(setup.integrations.filter((i) => !i.configured).map((i) => i.label))

  return (
    <div className="flex items-center gap-3 border-b border-accent/20 bg-accent/8 px-5 py-2.5 text-xs dark:bg-accent/12">
      <SquareTerminal className="size-4 shrink-0 text-accent dark:text-violet-300" />
      <div className="min-w-0 flex-1 leading-relaxed">
        <b>Terminal &amp; IDE integration isn’t set up.</b>{' '}
        <span className="text-neutral-600 dark:text-neutral-400">
          Runtimes you install here won’t be on your PATH in Terminal or VS Code until mise is added to {missing}. Restart
          open {TERMINALS} windows afterwards.
        </span>
      </div>
      <Button
        size="sm"
        variant="primary"
        loading={busy}
        onClick={async () => {
          if (await configure()) await onDone()
        }}
      >
        Configure Terminal &amp; IDE PATH
      </Button>
      <button
        title="Dismiss"
        onClick={() => {
          rememberDismiss()
          onDismiss()
        }}
        className="no-drag rounded p-1 text-neutral-500 hover:bg-black/8 hover:text-neutral-800 dark:hover:bg-white/10 dark:hover:text-neutral-200"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
