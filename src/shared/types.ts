// Types and IPC channel names shared by main, preload and renderer.

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface MiseStatus {
  found: boolean
  path: string | null
  version: string | null
  error?: string
}

export interface InstalledVersion {
  version: string
  requestedVersion?: string
  installPath: string
  installed: boolean
  active: boolean
  isGlobal: boolean
  /** Set when this version is a `mise link` to a folder managed by another tool */
  linkedTo?: string
}

export interface RecommendedVersion {
  version: string
  /** e.g. "Stable channel", "LTS", "Latest stable" */
  label: string
  /** One-line explanation of where the recommendation comes from */
  detail: string
  /** ISO date, when the source provides one */
  releasedAt?: string
}

/** A release line's support window, from endoflife.date */
export interface SupportCycle {
  /** e.g. "3.13", "26", "4.0" */
  name: string
  status: 'active' | 'security' | 'eol'
  isLts: boolean
  releasedAt?: string
  /** End of active support (bug fixes) */
  activeUntil?: string
  /** End of life (no more fixes at all) */
  eolAt?: string
}

export interface VersionDetails {
  tool: string
  version: string
  releasedAt?: string
  cycle?: SupportCycle
  /** Node only */
  node?: { lts: string | null; security: boolean; npm?: string }
  /** Release notes shown in the app (Markdown) */
  notes?: { markdown: string; source: string; url: string }
  /** Where to read the official notes when they can't be shown inline */
  notesUrl?: string
  /** Why notes are missing, e.g. GitHub's rate limit */
  notesError?: string
}

export interface RemoteVersions {
  /** Newest first. Includes `heldBack` versions. */
  versions: string[]
  /** Release dates by version, when the backend provides them */
  dates: Record<string, string>
  /** Support windows per release line (empty when unknown) */
  cycles: SupportCycle[]
  /** Very recent releases that mise hides by default (`minimum_release_age`) */
  heldBack: string[]
  /** The version to point users at: Flutter's stable channel, Node LTS, or mise's latest stable */
  recommended: RecommendedVersion | null
}

export interface RegistryTool {
  name: string
  description?: string
  backends: string[]
  aliases: string[]
}

export interface ProjectTool {
  tool: string
  version: string
  requestedVersion?: string
  installed: boolean
  installPath?: string
  sourcePath?: string
  /** true when the version is pinned by a config file inside the project folder */
  pinnedHere: boolean
}

/** An editor setting that points the IDE at a pinned runtime. */
export interface IdeSetting {
  tool: string
  editor: string
  /** Relative to the project, e.g. `.vscode/settings.json` */
  file: string
  key: string
  value: string
  current?: string
  /** Already points at the same folder */
  done: boolean
  /** Why MeezKit won't edit this file (comments it would lose, invalid JSON) */
  blocked?: string
  /** The file is committed to git, so the machine-specific path would be shared */
  tracked: boolean
}

/** A Git repository with version files that isn't tracked yet. */
export interface DiscoveredProject {
  path: string
  tools: string[]
}

/** A runtime version a file inside a project asks for (.nvmrc, pubspec.lock, go.mod…). */
export interface DetectedVersion {
  tool: string
  /** As written in the file, e.g. `>=3.41.0` */
  raw: string
  /** What to pass to `mise use --pin`, e.g. `3`; null when it can't be mapped automatically */
  spec: string | null
  file: string
  dir: string
  /** `dir` relative to the project, `.` for the project folder itself */
  relDir: string
}

export interface ProjectInfo {
  path: string
  name: string
  exists: boolean
  tools: ProjectTool[]
  error?: string
  untrusted?: boolean
}

export type Platform = 'darwin' | 'win32' | 'linux'

/** One place mise needs to be added: a shell startup file, or Windows' user PATH */
export interface ShellIntegration {
  id: string
  /** e.g. "~/.zshrc", "your PowerShell profile", "your user PATH" */
  label: string
  /** activate: interactive shells; shims: IDEs and apps started from the desktop */
  purpose: 'activate' | 'shims'
  configured: boolean
}

export interface SetupStatus {
  platform: Platform
  miseInstalled: boolean
  misePath: string | null
  miseVersion: string | null
  integrations: ShellIntegration[]
  /** How the 1-click installer will install mise ("manual" = no supported installer found) */
  installMethod: 'homebrew' | 'script' | 'winget' | 'scoop' | 'manual'
  /** Basename of the user's shell, e.g. "zsh", "bash", "fish", "powershell" */
  shell: string
}

export interface ShellConfigResult {
  /** Labels of the places that were updated */
  changed: string[]
  alreadyConfigured: string[]
}

export type LegacyKind =
  | 'python-framework'
  | 'homebrew'
  | 'homebrew-cask'
  | 'pyenv'
  | 'rbenv'
  | 'rvm'
  | 'fvm'
  | 'flutter-manual'
  | 'nvm'
  | 'nodenv'
  | 'fnm'
  | 'volta'
  | 'n'
  | 'goenv'
  | 'go-pkg'
  | 'sdkman'
  | 'java-vm'
  | 'asdf'
  | 'rubyinstaller'
  | 'scoop'

/** A runtime folder that `mise link <tool>@<version> <path>` can register. */
export interface LinkTarget {
  tool: string
  version: string
  path: string
}

export interface LegacyItem {
  id: string
  kind: LegacyKind
  source: string
  tool: string
  version: string
  path: string
  sizeBytes: number
  needsAdmin: boolean
  /** Versions inside this item that can be linked into mise */
  links: LinkTarget[]
  /** mise has a version linked into this folder; removing it breaks that link */
  linkedInMise: boolean
}

// ---------- Dev Cleaner ----------

export const CLEAN_CATEGORIES = ['caches', 'artifacts', 'mise', 'xcode', 'android', 'docker', 'ide', 'downloads', 'installers', 'logs', 'legacy'] as const
export type CleanCategory = (typeof CLEAN_CATEGORIES)[number]

/** Something the Dev Cleaner found and can remove. */
export interface CleanItem {
  id: string
  category: CleanCategory
  /** e.g. "npm cache", "old-landing-page", "python 3.9.18" */
  name: string
  /** One line on what it is and how it comes back */
  detail: string
  /** Short tag, e.g. "node_modules", "pyenv" */
  badge?: string
  /** Icon key, e.g. "node", "python", "docker" */
  icon: string
  /** Absent for things that aren't a folder (Docker images, simulators) */
  path?: string
  sizeBytes: number
  /** Pre-selected: removing it loses nothing that can't be downloaded or rebuilt */
  recommended: boolean
  /** Shown highlighted when the item is selected */
  warning?: string
  /** Removing it shows the system's admin prompt */
  needsAdmin?: boolean
  /** Last change (ISO date), when known */
  modifiedAt?: string
}

export type ScanEvent =
  | { type: 'start'; categories: CleanCategory[] }
  /** The folder or step a category is working on right now (throttled) */
  | { type: 'progress'; category: CleanCategory; current: string }
  | { type: 'items'; items: CleanItem[] }
  /** `note` explains an empty or skipped category, e.g. "Docker isn't running" */
  | { type: 'category-done'; category: CleanCategory; note?: string }
  | { type: 'done'; cancelled: boolean }

export type CleanEvent =
  | { type: 'item-start'; id: string }
  | { type: 'item-done'; id: string; freedBytes: number }
  | { type: 'item-error'; id: string; error: string }

export interface CleanSummary {
  freedBytes: number
  cleaned: string[]
  failed: { id: string; error: string }[]
  /** Folders went to the Trash instead of being deleted */
  trashed: boolean
}

export type Appearance = 'system' | 'light' | 'dark'

export interface CleanerSettings {
  /** Move folders to the Trash / Recycle Bin instead of deleting them */
  useTrash: boolean
  /** Build folders count as stale after this many days without changes */
  staleDays: number
  /** Extra folders searched for stale build folders */
  scanFolders: string[]
  /** Remind (system notification) when there's been no scan for a week */
  remindWeekly: boolean
}

/** One finished clean, for the history chart. */
export interface CleanRecord {
  at: string
  freedBytes: number
  items: number
}

export interface DiskSpace {
  freeBytes: number
  totalBytes: number
}

/** One entry in the Disk Explorer. */
export interface DiskEntry {
  name: string
  path: string
  isDir: boolean
  /** Files: known right away. Folders: null until measured with diskSize */
  sizeBytes: number | null
  modifiedAt?: string
}

// ---------- mise extras ----------

export interface OutdatedTool {
  tool: string
  requested: string
  current: string
  latest: string
  /** Config file that asks for it */
  source?: string
}

export interface MiseTask {
  name: string
  description: string
  source: string
  global: boolean
}

export interface ProjectEnv {
  /** Config file the variables live in (null: none yet; `mise set` creates mise.toml) */
  file: string | null
  vars: { key: string; value: string }[]
}

export interface DoctorReport {
  version: string
  activated: boolean
  shimsOnPath: boolean
  selfUpdateAvailable: boolean
  configFiles: string[]
  /** Human-readable `mise doctor` output, including any problems */
  text: string
}

/** What the Dev Cleaner must never scan or clean. */
export interface IgnoreRules {
  /** Folders (and everything inside them) */
  paths: string[]
  /** Whole categories that are skipped */
  categories: CleanCategory[]
}

/** A runtime installed by another tool, shown on its runtime page. */
export interface ExternalInstall {
  id: string
  tool: string
  version: string
  path: string
  source: string
  /** linkable: can be linked; linked: already linked into mise; version-taken: mise already has this version name */
  status: 'linkable' | 'linked' | 'version-taken'
}

/** A mise link whose original folder no longer exists */
export interface BrokenLink {
  version: string
  target: string
}

export interface ExternalInstalls {
  installs: ExternalInstall[]
  broken: BrokenLink[]
}

export type JobEvent =
  | { jobId: string; type: 'start'; command: string; label: string }
  | { jobId: string; type: 'data'; stream: 'stdout' | 'stderr'; chunk: string }
  | { jobId: string; type: 'exit'; code: number | null; error?: string }

export interface JobResult {
  jobId: string
  code: number | null
  ok: boolean
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion: string
  available: boolean
  /** Release page on GitHub */
  url: string
  publishedAt?: string
}

export type UpdateEvent =
  | { type: 'available'; info: UpdateInfo }
  | { type: 'progress'; phase: 'downloading' | 'verifying' | 'installing' | 'restarting'; percent?: number }

export const IPC = {
  miseStatus: 'mise:status',
  checkSetup: 'mise:checkSetup',
  installMise: 'mise:installMise',
  configureShell: 'mise:configureShell',
  trackedTools: 'tools:tracked',
  addTool: 'tools:add',
  removeTool: 'tools:remove',
  registry: 'mise:registry',
  installed: 'mise:installed',
  allInstalled: 'mise:all-installed',
  remote: 'mise:remote',
  install: 'mise:install',
  uninstall: 'mise:uninstall',
  setGlobal: 'mise:set-global',
  cancelJob: 'job:cancel',
  jobEvent: 'job:event',
  projectsList: 'projects:list',
  projectsAdd: 'projects:add',
  projectsRemove: 'projects:remove',
  projectInspect: 'projects:inspect',
  projectUse: 'projects:use',
  projectUnuse: 'projects:unuse',
  projectTrust: 'projects:trust',
  projectInstall: 'projects:install',
  projectDetect: 'projects:detect',
  projectIde: 'projects:ide',
  projectIdeApply: 'projects:ide-apply',
  projectsDiscover: 'projects:discover',
  projectsAddMany: 'projects:add-many',
  revealPath: 'shell:reveal',
  cleanerScan: 'cleaner:scan',
  cleanerCancel: 'cleaner:cancel',
  cleanerClean: 'cleaner:clean',
  scanEvent: 'cleaner:scan-event',
  cleanEvent: 'cleaner:clean-event',
  ignoreGet: 'cleaner:ignore-get',
  ignoreSet: 'cleaner:ignore-set',
  ignorePickFolder: 'cleaner:ignore-pick',
  cleanerSettingsGet: 'cleaner:settings-get',
  cleanerSettingsSet: 'cleaner:settings-set',
  cleanerHistory: 'cleaner:history',
  diskSpace: 'cleaner:disk-space',
  pickFolder: 'shell:pick-folder',
  appearanceGet: 'app:appearance-get',
  appearanceSet: 'app:appearance-set',
  diskList: 'disk:list',
  diskSize: 'disk:size',
  diskTrash: 'disk:trash',
  trayScan: 'tray:scan',
  miseOutdated: 'mise:outdated',
  miseUpgrade: 'mise:upgrade',
  miseDoctor: 'mise:doctor',
  projectTasks: 'projects:tasks',
  projectRunTask: 'projects:run-task',
  projectEnv: 'projects:env',
  projectEnvSet: 'projects:env-set',
  projectEnvUnset: 'projects:env-unset',
  external: 'mise:external',
  link: 'mise:link',
  removeBrokenLink: 'mise:removeBrokenLink',
  versionDetails: 'mise:versionDetails',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  updateEvent: 'update:event'
} as const

export interface MeezKitApi {
  /** The user's home folder (os.homedir() in the main process) */
  homeDir: string
  /** This app's version, e.g. "0.1.0" */
  appVersion: string
  platform: Platform
  checkForUpdate(): Promise<Result<UpdateInfo>>
  installUpdate(): Promise<Result<true>>
  onUpdateEvent(cb: (e: UpdateEvent) => void): () => void
  miseStatus(): Promise<MiseStatus>
  checkSetup(): Promise<SetupStatus>
  installMise(): Promise<Result<JobResult>>
  configureShell(): Promise<Result<ShellConfigResult>>
  trackedTools(): Promise<Result<string[]>>
  addTool(tool: string): Promise<Result<string[]>>
  removeTool(tool: string): Promise<Result<string[]>>
  registry(): Promise<Result<RegistryTool[]>>
  installed(tool: string): Promise<Result<InstalledVersion[]>>
  allInstalled(): Promise<Result<Record<string, InstalledVersion[]>>>
  remote(tool: string): Promise<Result<RemoteVersions>>
  install(tool: string, version: string): Promise<Result<JobResult>>
  uninstall(tool: string, version: string): Promise<Result<JobResult>>
  setGlobal(tool: string, version: string): Promise<Result<JobResult>>
  cancelJob(jobId: string): Promise<void>
  onJobEvent(cb: (e: JobEvent) => void): () => void
  projectsList(): Promise<Result<string[]>>
  projectsAdd(): Promise<Result<string[]>>
  projectsRemove(path: string): Promise<Result<string[]>>
  projectInspect(path: string): Promise<ProjectInfo>
  /** `mise use --pin tool@version` in the project, or in `dir` (a folder inside it); installs the version if needed */
  projectUse(path: string, tool: string, version: string, dir?: string): Promise<Result<JobResult>>
  /** Runtime versions the project's own files (and its subfolders') ask for */
  projectDetect(path: string): Promise<Result<DetectedVersion[]>>
  /** Editor settings that can point at the project's pinned runtimes */
  projectIde(path: string): Promise<Result<IdeSetting[]>>
  /** Writes settings picked by `${file}#${key}` */
  projectIdeApply(path: string, keys: string[]): Promise<Result<IdeSetting[]>>
  /** Git repositories with version files in the usual code folders, not tracked yet */
  projectsDiscover(): Promise<Result<DiscoveredProject[]>>
  /** Tracks folders returned by the last `projectsDiscover` */
  projectsAddMany(paths: string[]): Promise<Result<string[]>>
  projectUnuse(path: string, tool: string, configPath: string): Promise<Result<JobResult>>
  projectTrust(path: string): Promise<Result<JobResult>>
  /** Installs every tool version the project's config asks for (`mise install` in that folder) */
  projectInstall(path: string): Promise<Result<JobResult>>
  revealPath(path: string): Promise<void>
  /** Scans every category that isn't ignored. Items stream in through onScanEvent; resolves when done. */
  cleanerScan(): Promise<Result<CleanItem[]>>
  cleanerCancel(): Promise<void>
  /** Removes scanned items one by one. Progress streams through onCleanEvent. */
  cleanerClean(ids: string[]): Promise<Result<CleanSummary>>
  onScanEvent(cb: (e: ScanEvent) => void): () => void
  onCleanEvent(cb: (e: CleanEvent) => void): () => void
  ignoreGet(): Promise<Result<IgnoreRules>>
  ignoreSet(rules: IgnoreRules): Promise<Result<IgnoreRules>>
  /** Opens a folder picker; returns the chosen folder or null */
  ignorePickFolder(): Promise<Result<string | null>>
  pickFolder(title: string): Promise<Result<string | null>>
  cleanerSettingsGet(): Promise<Result<CleanerSettings>>
  cleanerSettingsSet(settings: CleanerSettings): Promise<Result<CleanerSettings>>
  cleanerHistory(): Promise<Result<CleanRecord[]>>
  diskSpace(): Promise<Result<DiskSpace>>
  appearanceGet(): Promise<Result<Appearance>>
  /** Light, dark, or follow the system (also switches native parts: sidebar, title bar, dialogs) */
  appearanceSet(mode: Appearance): Promise<Result<Appearance>>
  /** Lists a folder inside the home folder for the Disk Explorer */
  diskList(path: string): Promise<Result<DiskEntry[]>>
  /** Measures a folder from the latest listing */
  diskSize(path: string): Promise<Result<number>>
  /** Moves a file or folder from the latest listing to the Trash */
  diskTrash(path: string): Promise<Result<true>>
  /** "Scan now" from the tray menu */
  onTrayScan(cb: () => void): () => void
  /** `bump`: also list new major versions outside what configs request */
  miseOutdated(bump: boolean): Promise<Result<OutdatedTool[]>>
  /** Upgrades one tool (or all when tool is null); `bump` rewrites configs to the newest major */
  miseUpgrade(tool: string | null, bump: boolean): Promise<Result<JobResult>>
  miseDoctor(): Promise<Result<DoctorReport>>
  projectTasks(path: string): Promise<Result<MiseTask[]>>
  projectRunTask(path: string, task: string): Promise<Result<JobResult>>
  projectEnv(path: string): Promise<Result<ProjectEnv>>
  projectEnvSet(path: string, key: string, value: string): Promise<Result<ProjectEnv>>
  projectEnvUnset(path: string, key: string): Promise<Result<ProjectEnv>>
  external(tool: string): Promise<Result<ExternalInstalls>>
  link(id: string): Promise<Result<JobResult>>
  removeBrokenLink(tool: string, version: string): Promise<Result<true>>
  versionDetails(tool: string, version: string, releasedAt?: string): Promise<Result<VersionDetails>>
}
