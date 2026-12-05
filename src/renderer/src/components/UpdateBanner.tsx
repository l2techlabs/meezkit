import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ExternalLink, Sparkles, X } from 'lucide-react'
import type { UpdateEvent, UpdateInfo } from '@shared/types'
import { api, useApp } from '../store'
import { Button, Spinner } from './ui'

const DISMISS_KEY = 'meezkit.dismissedUpdate'
type Progress = Extract<UpdateEvent, { type: 'progress' }>

function dismissedVersion(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY)
  } catch {
    return null
  }
}

/** Update state shared by the banner and the sidebar's "Check for updates". */
export function useUpdates(): {
  update: UpdateInfo | null
  progress: Progress | null
  showBanner: boolean
  checking: boolean
  checkNow: () => Promise<void>
  install: () => Promise<void>
  dismiss: () => void
} {
  const { notify } = useApp()
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [dismissed, setDismissed] = useState<string | null>(dismissedVersion)
  const [checking, setChecking] = useState(false)

  useEffect(
    () =>
      api.onUpdateEvent((e) => {
        if (e.type === 'available') setUpdate(e.info)
        else setProgress(e)
      }),
    []
  )

  const checkNow = useCallback(async () => {
    setChecking(true)
    const res = await api.checkForUpdate()
    setChecking(false)
    if (!res.ok) return notify('error', res.error)
    if (res.data.available) {
      setUpdate(res.data)
      setDismissed(null)
    } else notify('success', `You’re on the latest version (MeezKit ${res.data.currentVersion}).`)
  }, [notify])

  const install = useCallback(async () => {
    setProgress({ type: 'progress', phase: 'downloading', percent: 0 })
    const res = await api.installUpdate()
    if (!res.ok) {
      setProgress(null)
      notify('error', res.error)
    }
    // On success the app quits and relaunches on its own.
  }, [notify])

  const dismiss = useCallback(() => {
    if (!update) return
    try {
      localStorage.setItem(DISMISS_KEY, update.latestVersion)
    } catch {
      // storage unavailable: the banner returns next launch
    }
    setDismissed(update.latestVersion)
  }, [update])

  return {
    update,
    progress,
    showBanner: !!update?.available && (dismissed !== update.latestVersion || !!progress),
    checking,
    checkNow,
    install,
    dismiss
  }
}

const PHASES: Record<Progress['phase'], string> = {
  downloading: 'Downloading update',
  verifying: 'Verifying download',
  installing: 'Installing',
  restarting: 'Restarting MeezKit'
}

export function UpdateBanner({
  update,
  progress,
  onInstall,
  onDismiss
}: {
  update: UpdateInfo
  progress: Progress | null
  onInstall: () => void
  onDismiss: () => void
}): ReactNode {
  return (
    <div className="border-b border-accent/25 bg-gradient-to-r from-accent/15 to-indigo-500/10 px-5 py-2.5 text-xs">
      <div className="flex items-center gap-3">
        <Sparkles className="size-4 shrink-0 text-accent dark:text-violet-300" />
        <div className="min-w-0 flex-1">
          {progress ? (
            <span className="flex items-center gap-2 font-medium">
              <Spinner className="size-3" />
              {PHASES[progress.phase]}
              {progress.phase === 'downloading' && progress.percent !== undefined && ` · ${progress.percent}%`}…
            </span>
          ) : (
            <>
              <b>MeezKit {update.latestVersion} is available.</b>{' '}
              <span className="text-neutral-600 dark:text-neutral-400">You have {update.currentVersion}.</span>{' '}
              <a
                href={update.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-accent hover:underline dark:text-violet-300"
              >
                What’s new <ExternalLink className="size-3" />
              </a>
            </>
          )}
        </div>
        {!progress && (
          <>
            <Button size="sm" variant="primary" onClick={onInstall}>
              Update &amp; Restart
            </Button>
            <button
              title="Remind me later"
              onClick={onDismiss}
              className="no-drag rounded p-1 text-neutral-500 hover:bg-black/8 hover:text-neutral-800 dark:hover:bg-white/10 dark:hover:text-neutral-200"
            >
              <X className="size-3.5" />
            </button>
          </>
        )}
      </div>
      {progress?.phase === 'downloading' && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${progress.percent ?? 0}%` }} />
        </div>
      )}
    </div>
  )
}
