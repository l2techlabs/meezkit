import { useEffect, useState, type ReactNode } from 'react'
import type { Appearance } from '@shared/types'
import { EyeOff, FolderOpen, FolderPlus, FolderSearch, Monitor, Moon, Sun, X } from 'lucide-react'
import { api } from '../store'
import { CATEGORY_META, categoriesFor } from './cleaner/parts'
import { useCleaner } from './cleaner/store'
import { Button, Panel, SectionHeader, Toggle, cn, tildify, REVEAL_LABEL } from './ui'
import { useApp } from '../store'

export function SettingsView(): ReactNode {
  const { ignore, saveIgnore, settings, saveSettings } = useCleaner()
  const trashName = api.platform === 'win32' ? 'Recycle Bin' : 'Trash'

  const addScanFolder = async (): Promise<void> => {
    const res = await api.pickFolder('Look for stale build folders in…')
    if (res.ok && res.data && !settings.scanFolders.includes(res.data)) {
      await saveSettings({ ...settings, scanFolders: [...settings.scanFolders, res.data] })
    }
  }

  const addFolder = async (): Promise<void> => {
    const res = await api.ignorePickFolder()
    if (res.ok && res.data && !ignore.paths.includes(res.data)) await saveIgnore({ ...ignore, paths: [...ignore.paths, res.data] })
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 p-6">
        <AppearancePicker />

        <section>
          <SectionHeader title="Cleaning" />
          <Panel>
            <Row
              title={`Move to the ${trashName} instead of deleting`}
              detail={`Folders MeezKit removes go to the ${trashName}, so you can put them back. Space is freed when you empty it. Tools that clean themselves (brew, docker, mise, xcrun) aren’t affected.`}
            >
              <Toggle checked={settings.useTrash} label="" onChange={(v) => saveSettings({ ...settings, useTrash: v })} />
            </Row>
            <Row title="Weekly reminder" detail="A notification when you haven’t scanned for a week (while MeezKit is open).">
              <Toggle checked={settings.remindWeekly} label="" onChange={(v) => saveSettings({ ...settings, remindWeekly: v })} />
            </Row>
            <Row title="Build folders count as stale after" detail="node_modules, target, .venv… in projects with no changes for this long.">
              <select
                value={settings.staleDays}
                onChange={(e) => saveSettings({ ...settings, staleDays: Number(e.target.value) })}
                aria-label="Days before a build folder counts as stale"
                className="no-drag h-7 rounded-md border border-black/10 bg-white px-2 text-xs dark:border-white/10 dark:bg-white/5"
              >
                {[...new Set([7, 14, 30, 60, 90, 180, 365, settings.staleDays])]
                  .sort((a, b) => a - b)
                  .map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
              </select>
            </Row>
          </Panel>
        </section>

        <section>
          <SectionHeader title="Where to look for build folders">
            <Button size="sm" icon={<FolderPlus className="size-3" />} onClick={addScanFolder}>
              Add Folder…
            </Button>
          </SectionHeader>
          <Panel>
            <div className="flex items-start gap-2 border-b border-black/5 px-4 py-2.5 text-[11px] text-neutral-500 dark:border-white/5">
              <FolderSearch className="mt-px size-3.5 shrink-0" />
              Always searched: your projects on the Projects page, and ~/Developer, ~/Projects and ~/Code when they exist.
            </div>
            {settings.scanFolders.map((p) => (
              <PathRow key={p} path={p} title="Stop searching here" onRemove={() => saveSettings({ ...settings, scanFolders: settings.scanFolders.filter((x) => x !== p) })} />
            ))}
          </Panel>
        </section>

        <section>
          <SectionHeader title="Dev Cleaner — what to scan" />
          <Panel>
            {categoriesFor(api.platform).map((c) => {
              const { icon: Icon, label, blurb } = CATEGORY_META[c]
              const on = !ignore.categories.includes(c)
              return (
                <div key={c} className="flex items-center gap-3 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
                  <Icon className="size-4 shrink-0 text-neutral-500" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium">{label}</div>
                    <div className="truncate text-[11px] text-neutral-500">{blurb}</div>
                  </div>
                  <Toggle
                    checked={on}
                    label={on ? 'Scan' : 'Skip'}
                    onChange={(v) =>
                      saveIgnore({ ...ignore, categories: v ? ignore.categories.filter((x) => x !== c) : [...ignore.categories, c] })
                    }
                  />
                </div>
              )
            })}
          </Panel>
        </section>

        <section>
          <SectionHeader title="Never scan or clean">
            <Button size="sm" icon={<FolderPlus className="size-3" />} onClick={addFolder}>
              Add Folder…
            </Button>
          </SectionHeader>
          <Panel>
            {ignore.paths.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-6 py-8 text-center text-xs text-neutral-500">
                <EyeOff className="size-5 text-neutral-400" />
                <p>
                  No ignored folders. Add one here, or use the <EyeOff className="inline size-3 align-[-2px]" /> button on any scan
                  result.
                </p>
                <p className="text-[11px]">Anything inside an ignored folder is skipped too.</p>
              </div>
            ) : (
              ignore.paths.map((p) => (
                <PathRow key={p} path={p} title="Stop ignoring" onRemove={() => saveIgnore({ ...ignore, paths: ignore.paths.filter((x) => x !== p) })} />
              ))
            )}
          </Panel>
        </section>
      </div>
    </div>
  )
}

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }): ReactNode {
  return (
    <div className="flex items-center gap-4 border-b border-black/5 px-4 py-2.5 last:border-b-0 dark:border-white/5">
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium">{title}</div>
        <div className="text-[11px] leading-snug text-neutral-500">{detail}</div>
      </div>
      {children}
    </div>
  )
}

function PathRow({ path, title, onRemove }: { path: string; title: string; onRemove: () => void }): ReactNode {
  return (
    <div className="flex items-center gap-3 border-b border-black/5 px-4 py-2 last:border-b-0 dark:border-white/5">
      <button
        onClick={() => api.revealPath(path)}
        title={REVEAL_LABEL}
        className="no-drag flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono text-[11.5px] text-neutral-600 hover:text-accent dark:text-neutral-300"
      >
        <FolderOpen className="size-3.5 shrink-0 text-neutral-400" />
        <span className="truncate">{tildify(path)}</span>
      </button>
      <button
        onClick={onRemove}
        title={title}
        aria-label={`${title}: ${path}`}
        className="no-drag rounded p-1 text-neutral-400 hover:bg-black/8 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

const MODES: { id: Appearance; label: string; icon: ReactNode }[] = [
  { id: 'system', label: 'System', icon: <Monitor className="size-3.5" /> },
  { id: 'light', label: 'Light', icon: <Sun className="size-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="size-3.5" /> }
]

function AppearancePicker(): ReactNode {
  const { notify } = useApp()
  const [mode, setMode] = useState<Appearance | null>(null)
  useEffect(() => {
    api.appearanceGet().then((res) => res.ok && setMode(res.data))
  }, [])

  const choose = async (next: Appearance): Promise<void> => {
    setMode(next)
    const res = await api.appearanceSet(next)
    if (!res.ok) notify('error', res.error)
  }

  return (
    <section>
      <SectionHeader title="Appearance" />
      <Panel>
        <Row title="Theme" detail="Follow your system’s light or dark setting, or pick one for MeezKit.">
          <div role="radiogroup" aria-label="Theme" className="flex rounded-lg bg-black/5 p-0.5 dark:bg-white/8">
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                onClick={() => choose(m.id)}
                className={cn(
                  'no-drag flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors',
                  mode === m.id
                    ? 'bg-white font-medium text-neutral-900 shadow-sm dark:bg-white/15 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                )}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
        </Row>
      </Panel>
    </section>
  )
}
