import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpCircle, Boxes, FolderGit2, HardDrive, Settings, Sparkles, Stethoscope, Terminal, WifiOff } from 'lucide-react'
import type { SetupStatus } from '@shared/types'
import { AppProvider, api, useApp } from './store'
import { cn } from './components/ui'
import appIcon from './assets/icon.png'
import { RuntimesView } from './components/RuntimesView'
import { ProjectsView } from './components/ProjectsView'
import { DevCleaner } from './components/cleaner/DevCleaner'
import { CleanerProvider, useCleaner } from './components/cleaner/store'
import { SettingsView } from './components/SettingsView'
import { DoctorView, UpdatesView } from './components/MisePages'
import { DiskExplorer } from './components/DiskExplorer'
import { LogDrawer } from './components/LogDrawer'
import { Toasts } from './components/Toasts'
import { ShellSetupBanner, WelcomeSetup, isShellBannerDismissed, needsShellSetup } from './components/Onboarding'
import { UpdateBanner, useUpdates } from './components/UpdateBanner'
import { ConfirmProvider } from './components/ConfirmDialog'
import { AboutDialog } from './components/AboutDialog'

type Tab = 'cleaner' | 'disk' | 'runtimes' | 'projects' | 'updates' | 'doctor' | 'settings'

interface TabDef {
  id: Tab
  label: string
  icon: ReactNode
  subtitle: string
  /** Needs mise installed */
  mise?: boolean
}

const CLEANER: TabDef = {
  id: 'cleaner',
  label: 'Dev Cleaner',
  icon: <Sparkles className="size-4" />,
  subtitle: 'Reclaim disk space from caches, build folders and old SDKs'
}
const DISK: TabDef = {
  id: 'disk',
  label: 'Disk Explorer',
  icon: <HardDrive className="size-4" />,
  subtitle: 'See what’s using space in your home folder'
}
const MISE_TABS: TabDef[] = [
  { id: 'runtimes', label: 'Runtimes', icon: <Boxes className="size-4" />, subtitle: 'Install and manage tool versions', mise: true },
  { id: 'projects', label: 'Projects', icon: <FolderGit2 className="size-4" />, subtitle: 'Pin versions, run tasks and set env vars per project', mise: true },
  { id: 'updates', label: 'Updates', icon: <ArrowUpCircle className="size-4" />, subtitle: 'Upgrade the tools your configs use', mise: true },
  { id: 'doctor', label: 'Doctor', icon: <Stethoscope className="size-4" />, subtitle: 'Check that mise is set up correctly', mise: true }
]
const SETTINGS: TabDef = {
  id: 'settings',
  label: 'Settings',
  icon: <Settings className="size-4" />,
  subtitle: 'Appearance, Dev Cleaner options and what it never touches'
}
const TABS = [CLEANER, DISK, ...MISE_TABS, SETTINGS]

function NavButton({ t, active, onClick, extra }: { t: TabDef; active: boolean; onClick: () => void; extra?: ReactNode }): ReactNode {
  return (
    <button
      onClick={onClick}
      className={cn(
        'no-drag flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
        active ? 'bg-black/8 font-medium dark:bg-white/12' : 'text-neutral-700 hover:bg-black/4 dark:text-neutral-300 dark:hover:bg-white/6'
      )}
    >
      <span className={active ? 'text-accent dark:text-violet-300' : 'text-neutral-500'}>{t.icon}</span>
      {t.label}
      {extra}
    </button>
  )
}

/** The "mise" section label, with mise's status: the tool that powers the pages below it. */
function MiseHeader({ setup, onClick }: { setup: SetupStatus | null; onClick: () => void }): ReactNode {
  const state = setup === null ? 'Locating…' : setup.miseInstalled ? setup.miseVersion ?? 'installed' : 'not installed'
  return (
    <button
      onClick={onClick}
      title={setup?.misePath ? `Powered by mise · ${setup.misePath}` : 'Powered by mise'}
      className="no-drag mt-4 mb-1 flex items-center gap-1.5 px-2.5 text-left text-[10.5px] text-neutral-500"
    >
      <span className="font-semibold tracking-wider uppercase">mise</span>
      <span className="ml-auto flex min-w-0 items-center gap-1 font-mono normal-case">
        <span
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            setup === null ? 'bg-neutral-400' : setup.miseInstalled ? 'bg-emerald-500' : 'bg-red-500'
          )}
        />
        <span className={cn('truncate', setup && !setup.miseInstalled && 'text-red-500')}>{state}</span>
      </span>
    </button>
  )
}

/** A live hint next to "Dev Cleaner" while it works in the background. */
function CleanerBadge(): ReactNode {
  const { phase } = useCleaner()
  if (phase !== 'scanning' && phase !== 'cleaning') return null
  return <span className="ml-auto size-2 rounded-full bg-accent motion-safe:animate-pulse" title={phase === 'scanning' ? 'Scanning…' : 'Cleaning…'} />
}

function Logo(): ReactNode {
  return (
    <div className="flex items-center gap-2.5">
      <img src={appIcon} alt="" className="size-9 -m-0.5" draggable={false} />
      <div className="leading-tight">
        <div className="text-[14px] font-semibold tracking-tight">MeezKit</div>
        <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">by l2techlabs</div>
      </div>
    </div>
  )
}

/** Tracks the browser's online/offline state. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

function Shell(): ReactNode {
  const [tab, setTab] = useState<Tab>('cleaner')
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const [bannerDismissed, setBannerDismissed] = useState(isShellBannerDismissed)
  const { jobs, drawerOpen, setDrawerOpen } = useApp()
  const running = jobs.filter((j) => j.status === 'running').length
  const updates = useUpdates()
  const [aboutOpen, setAboutOpen] = useState(false)
  const online = useOnline()

  const refreshSetup = async (): Promise<void> => setSetup(await api.checkSetup())
  const cleaner = useCleaner()
  const cleanerRef = useRef(cleaner)
  useEffect(() => {
    cleanerRef.current = cleaner
  })
  // "Scan Now" in the tray menu
  useEffect(
    () =>
      api.onTrayScan(() => {
        setTab('cleaner')
        const { phase, scan } = cleanerRef.current
        if (phase !== 'scanning' && phase !== 'cleaning') void scan()
      }),
    []
  )

  useEffect(() => {
    refreshSetup()
  }, [])

  const current = TABS.find((t) => t.id === tab)!

  return (
    <div className="flex h-full">
      {/* Sidebar: transparent so the native vibrancy shows through */}
      <aside
        className={cn(
          'drag flex w-56 shrink-0 flex-col px-3 pb-3',
          // macOS: room for the traffic lights over a translucent sidebar
          api.platform === 'darwin' ? 'bg-neutral-200/60 pt-12 dark:bg-neutral-800/70' : 'bg-neutral-100 pt-5 dark:bg-neutral-800'
        )}
      >
        <div className="mb-5 px-2">
          <Logo />
        </div>
        <nav className="flex flex-col gap-0.5">
          <NavButton t={CLEANER} active={tab === 'cleaner'} onClick={() => setTab('cleaner')} extra={<CleanerBadge />} />
          <NavButton t={DISK} active={tab === 'disk'} onClick={() => setTab('disk')} />
          <MiseHeader setup={setup} onClick={() => setTab('runtimes')} />
          {MISE_TABS.map((t) => (
            <NavButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-0.5">
          <NavButton t={SETTINGS} active={tab === 'settings'} onClick={() => setTab('settings')} />
          <button
            onClick={() => setDrawerOpen(!drawerOpen)}
            className="no-drag flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-neutral-700 hover:bg-black/4 dark:text-neutral-300 dark:hover:bg-white/6"
          >
            <Terminal className="size-4 text-neutral-500" />
            Activity
            {running > 0 && (
              <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">{running}</span>
            )}
          </button>
          <div className="rounded-md px-2.5 py-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <button
                onClick={() => setAboutOpen(true)}
                title="About MeezKit"
                className="no-drag hover:text-accent hover:underline dark:hover:text-violet-300"
              >
                MeezKit {api.appVersion}
              </button>
              <span aria-hidden>·</span>
              <button
                onClick={updates.checkNow}
                disabled={updates.checking}
                className="no-drag hover:text-accent hover:underline disabled:opacity-60 dark:hover:text-violet-300"
              >
                {updates.checking ? 'Checking…' : 'Check for updates'}
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col border-l border-black/10 bg-white dark:border-white/10 dark:bg-neutral-900">
        <header className="drag flex h-12 shrink-0 items-center gap-3 border-b border-black/8 px-5 dark:border-white/8">
          <h1 className="text-[14px] font-semibold">{current.label}</h1>
          <span className="text-xs text-neutral-500">{current.subtitle}</span>
        </header>

        {!online && (
          <div className="flex items-center gap-2 border-b border-black/8 bg-neutral-100 px-5 py-2 text-xs text-neutral-600 dark:border-white/8 dark:bg-white/5 dark:text-neutral-300">
            <WifiOff className="size-3.5 shrink-0" />
            You’re offline. Installed runtimes still work here; version lists, release notes and update checks need the
            internet.
          </div>
        )}

        {updates.showBanner && updates.update && (
          <UpdateBanner
            update={updates.update}
            progress={updates.progress}
            onInstall={updates.install}
            onDismiss={updates.dismiss}
          />
        )}

        {current.mise && setup && !bannerDismissed && needsShellSetup(setup) && (
          <ShellSetupBanner setup={setup} onDone={refreshSetup} onDismiss={() => setBannerDismissed(true)} />
        )}

        <div className="min-h-0 flex-1">
          {tab === 'cleaner' && <DevCleaner onOpenSettings={() => setTab('settings')} />}
          {tab === 'disk' && <DiskExplorer />}
          {tab === 'settings' && <SettingsView />}
          {current.mise &&
            (setup && !setup.miseInstalled ? (
              <WelcomeSetup setup={setup} onDone={refreshSetup} />
            ) : (
              // mise pages mount only once mise is available, so they always load fresh data.
              setup && (
                <>
                  {tab === 'runtimes' && <RuntimesView />}
                  {tab === 'projects' && <ProjectsView />}
                  {tab === 'updates' && <UpdatesView />}
                  {tab === 'doctor' && <DoctorView />}
                </>
              )
            ))}
        </div>
        <LogDrawer />
      </main>
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      <Toasts />
    </div>
  )
}

export default function App(): ReactNode {
  return (
    <AppProvider>
      <CleanerProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </CleanerProvider>
    </AppProvider>
  )
}
