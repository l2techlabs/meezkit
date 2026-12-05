// Everything that differs between macOS, Windows and Linux lives here, so the
// rest of the main process stays platform-neutral.
import { execFile } from 'node:child_process'
import { accessSync, constants, existsSync } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

export const HOME = homedir()
export const isMac = process.platform === 'darwin'
export const isWin = process.platform === 'win32'
export const isLinux = process.platform === 'linux'

const LOCALAPPDATA = process.env.LOCALAPPDATA || join(HOME, 'AppData', 'Local')

/** mise's data folder (installs/, shims/) — same rules mise itself uses. */
export const MISE_DATA_DIR =
  process.env.MISE_DATA_DIR ||
  (isWin ? join(LOCALAPPDATA, 'mise') : join(process.env.XDG_DATA_HOME || join(HOME, '.local/share'), 'mise'))
export const MISE_SHIMS = join(MISE_DATA_DIR, 'shims')

export function isExecutable(p: string): boolean {
  try {
    accessSync(p, isWin ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * GUI apps don't read shell startup files, so their PATH misses the places
 * mise, Homebrew and build toolchains live. These are prepended for every
 * command MeezKit runs.
 */
export const EXTRA_PATHS: string[] = isWin
  ? [
      MISE_SHIMS,
      join(LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'),
      join(HOME, 'scoop', 'shims'),
      join(HOME, '.cargo', 'bin')
    ]
  : isMac
    ? ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/usr/local/sbin', join(HOME, '.local/bin'), MISE_SHIMS]
    : [
        join(HOME, '.local/bin'),
        MISE_SHIMS,
        '/home/linuxbrew/.linuxbrew/bin',
        join(HOME, '.linuxbrew/bin'),
        '/usr/local/bin',
        join(HOME, '.cargo/bin')
      ]

/** Where the mise binary is usually installed, checked in order. */
export const MISE_CANDIDATES: string[] = isWin
  ? [
      join(LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'mise.exe'),
      join(HOME, 'scoop', 'shims', 'mise.exe'),
      join(LOCALAPPDATA, 'mise', 'bin', 'mise.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\mise.exe',
      join(HOME, '.cargo', 'bin', 'mise.exe')
    ]
  : isMac
    ? ['/opt/homebrew/bin/mise', '/usr/local/bin/mise', join(HOME, '.local/bin/mise'), join(HOME, '.cargo/bin/mise')]
    : [
        join(HOME, '.local/bin/mise'),
        '/usr/bin/mise',
        '/usr/local/bin/mise',
        '/home/linuxbrew/.linuxbrew/bin/mise',
        join(HOME, '.linuxbrew/bin/mise'),
        join(HOME, '.cargo/bin/mise')
      ]

/** Package-manager locations of mise whose bin folder is already on a normal login PATH. */
export const MISE_ON_LOGIN_PATH = isMac
  ? ['/opt/homebrew/bin/mise', '/usr/local/bin/mise']
  : ['/usr/bin/mise', '/usr/local/bin/mise', '/home/linuxbrew/.linuxbrew/bin/mise']

export const userShell = (): string => (isWin ? 'powershell' : basename(process.env.SHELL || (isMac ? '/bin/zsh' : '/bin/bash')))

function run(cmd: string, args: string[], timeout = 10_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, windowsHide: true, env: process.env }, (err, stdout, stderr) =>
      err ? reject(new Error((stderr?.toString() || err.message).trim())) : resolve(stdout.toString())
    )
  })
}

export const powershell = (script: string, timeout = 30_000): Promise<string> =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], timeout)

/** Asks the user's own shell where mise is (covers installs we don't know about). */
export async function findMiseViaShell(): Promise<string | null> {
  try {
    if (isWin) {
      const out = await run('where.exe', ['mise'], 8000)
      return out.split(/\r?\n/).map((l) => l.trim()).find((l) => /mise(\.exe)?$/i.test(l)) ?? null
    }
    const shell = process.env.SHELL || (isMac ? '/bin/zsh' : '/bin/bash')
    const name = basename(shell)
    // `mise activate` defines a shell function called mise; these print the binary instead.
    const lookup = name === 'zsh' ? 'whence -p mise' : name === 'fish' ? 'command -s mise' : name === 'bash' ? 'type -P mise' : 'command -v mise'
    const out = await run(shell, ['-ilc', lookup], 8000)
    return (
      out
        .split('\n')
        .map((l) => l.trim())
        .reverse()
        .find((l) => l.startsWith('/') && l.endsWith('mise')) ?? null
    )
  } catch {
    return null
  }
}

// ---------- installing mise ----------

export type InstallMethod = 'homebrew' | 'script' | 'winget' | 'scoop' | 'manual'

const BREW = isMac
  ? ['/opt/homebrew/bin/brew', '/usr/local/bin/brew']
  : ['/home/linuxbrew/.linuxbrew/bin/brew', join(HOME, '.linuxbrew/bin/brew')]

export const findBrew = (): string | null => (isWin ? null : (BREW.find(isExecutable) ?? null))

const WINGET = join(LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'winget.exe')
const SCOOP = join(HOME, 'scoop', 'shims', 'scoop.cmd')

export function installMethod(): InstallMethod {
  if (isWin) return existsSync(WINGET) ? 'winget' : existsSync(SCOOP) ? 'scoop' : 'manual'
  if (findBrew()) return 'homebrew'
  return existsSync('/usr/bin/curl') || existsSync('/bin/curl') ? 'script' : 'manual'
}

/** The command that installs mise with the given method: [binary, args, label]. */
export function installCommand(method: InstallMethod): [string, string[], string] | null {
  switch (method) {
    case 'homebrew':
      return [findBrew()!, ['install', 'mise'], 'Install mise (Homebrew)']
    case 'script':
      return ['/bin/sh', ['-c', 'curl -fsSL https://mise.run | sh'], 'Install mise (mise.run)']
    case 'winget':
      return [
        WINGET,
        ['install', '--id', 'jdx.mise', '--exact', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'],
        'Install mise (winget)'
      ]
    case 'scoop':
      return ['cmd.exe', ['/d', '/c', SCOOP, 'install', 'mise'], 'Install mise (Scoop)']
    default:
      return null
  }
}

// ---------- shell / IDE integration ----------

export interface ShellTarget {
  id: string
  /** Shown to the user, e.g. "~/.zshrc" or "your user PATH" */
  label: string
  purpose: 'activate' | 'shims'
  /** File to append to; absent for Windows' user PATH */
  file?: string
  /** True when this target is already set up, given the file's current text */
  isConfigured: (text: string) => boolean
  /** Text to append (files only) */
  snippet?: (misePath: string | null) => string
}

const tilde = (p: string): string => (p.startsWith(HOME) ? '~' + p.slice(HOME.length) : p)
/** `$HOME/…` form of a path for shell startup files */
const homeRef = (p: string): string => (p.startsWith(HOME + '/') ? '$HOME' + p.slice(HOME.length) : p)

/** Matches `mise activate <shell>`, including absolute/quoted forms like `"$HOME/.local/bin/mise" activate zsh`. */
const activateRe = (shell: string): RegExp => new RegExp(`mise["']?\\s+activate\\s+${shell}`)

/** Plain `mise` works when it's on the login PATH; otherwise reference the binary by path. */
function miseRef(misePath: string | null): string {
  if (!misePath || MISE_ON_LOGIN_PATH.includes(misePath)) return 'mise'
  return `"${homeRef(misePath)}"`
}

const shimsExport = (): string => `\n# MeezKit\nexport PATH="${homeRef(MISE_SHIMS)}:$PATH"\n`
const hasShims = (t: string): boolean => t.includes(MISE_SHIMS) || t.includes(homeRef(MISE_SHIMS)) || t.includes('mise/shims')

/** Where mise needs to be added for the user's shell and for IDEs launched from the desktop. */
export async function shellTargets(): Promise<ShellTarget[]> {
  if (isWin) {
    // Documents may be redirected (e.g. to OneDrive), so ask Windows where it is.
    const docs = (await powershell("[Environment]::GetFolderPath('MyDocuments')").catch(() => '')).trim() || join(HOME, 'Documents')
    const profile = join(docs, 'PowerShell', 'Microsoft.PowerShell_profile.ps1')
    return [
      {
        id: 'pwsh-profile',
        label: 'your PowerShell profile',
        purpose: 'activate',
        file: profile,
        isConfigured: (t) => /mise(\.exe)?["']?\s+activate\s+pwsh/i.test(t),
        snippet: () => '\n# MeezKit\n(& mise activate pwsh) | Out-String | Invoke-Expression\n'
      },
      {
        id: 'user-path',
        label: 'your user PATH',
        purpose: 'shims',
        isConfigured: (t) => t.toLowerCase().split(';').includes(MISE_SHIMS.toLowerCase())
      }
    ]
  }

  const shell = userShell()
  if (shell === 'fish') {
    const config = join(HOME, '.config/fish/config.fish')
    return [
      {
        id: 'fish-config',
        label: tilde(config),
        purpose: 'activate',
        file: config,
        isConfigured: (t) => activateRe('fish').test(t),
        snippet: (m) => `\n# MeezKit\n${miseRef(m)} activate fish | source\n`
      },
      {
        id: 'profile',
        label: '~/.profile',
        purpose: 'shims',
        file: join(HOME, '.profile'),
        isConfigured: hasShims,
        snippet: shimsExport
      }
    ]
  }

  const isBash = shell === 'bash'
  // macOS terminals start bash as a login shell (reads ~/.bash_profile, not ~/.bashrc); Linux terminals read ~/.bashrc.
  const rc = join(HOME, isBash ? (isMac ? '.bash_profile' : '.bashrc') : '.zshrc')
  const login = join(HOME, isBash ? (isMac ? '.bash_profile' : '.profile') : '.zprofile')
  const name = isBash ? 'bash' : 'zsh'
  return [
    {
      id: 'rc',
      label: tilde(rc),
      purpose: 'activate',
      file: rc,
      isConfigured: (t) => activateRe(name).test(t),
      snippet: (m) => `\n# MeezKit\neval "$(${miseRef(m)} activate ${name})"\n`
    },
    { id: 'login', label: tilde(login), purpose: 'shims', file: login, isConfigured: hasShims, snippet: shimsExport }
  ]
}

/** Windows only: the user-level PATH from the registry. */
export const readUserPath = (): Promise<string> =>
  powershell("[Environment]::GetEnvironmentVariable('Path','User')").then((s) => s.trim())

/** Windows only: prepends mise's shims folder to the user-level PATH (affects newly started apps). */
export async function addShimsToUserPath(): Promise<void> {
  const shims = MISE_SHIMS.replace(/'/g, "''")
  await powershell(
    `$p = [Environment]::GetEnvironmentVariable('Path','User'); ` +
      `if (-not $p) { $p = '' }; ` +
      `if (($p -split ';') -notcontains '${shims}') { [Environment]::SetEnvironmentVariable('Path', ('${shims};' + $p).TrimEnd(';'), 'User') }`
  )
}

// ---------- removing folders that need admin rights ----------

export async function removeAsAdmin(path: string): Promise<void> {
  if (isMac) {
    // Native password / Touch ID prompt.
    const esc = path.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    await run('/usr/bin/osascript', ['-e', `do shell script "/bin/rm -rf " & quoted form of "${esc}" with administrator privileges`], 120_000).catch(
      (e: Error) => {
        throw new Error(/-128|User canceled/i.test(e.message) ? 'Authorization was cancelled.' : e.message)
      }
    )
  } else if (isWin) {
    // UAC prompt; the elevated PowerShell deletes the folder. -EncodedCommand avoids any quoting issues.
    const inner = `Remove-Item -LiteralPath '${path.replace(/'/g, "''")}' -Recurse -Force`
    const encoded = Buffer.from(inner, 'utf16le').toString('base64')
    await powershell(
      `$p = Start-Process -FilePath powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden ` +
        `-ArgumentList '-NoProfile','-EncodedCommand','${encoded}'; exit $p.ExitCode`,
      120_000
    ).catch((e: Error) => {
      throw new Error(/canceled|cancelled/i.test(e.message) ? 'Authorization was cancelled.' : e.message)
    })
  } else {
    // Desktop polkit prompt.
    if (!existsSync('/usr/bin/pkexec')) throw new Error('This folder needs admin rights to remove, and pkexec isn’t available.')
    await run('/usr/bin/pkexec', ['/bin/rm', '-rf', '--', path], 120_000).catch((e: Error) => {
      throw new Error(/dismissed|not authorized|126/i.test(e.message) ? 'Authorization was cancelled.' : e.message)
    })
  }
}

// ---------- folder sizes ----------

/** Total size of a folder in bytes (without following symlinks). */
export async function dirSize(path: string): Promise<number> {
  if (!isWin) {
    return new Promise((resolve) => {
      // du exits non-zero on unreadable subfolders but still prints a total.
      execFile('/usr/bin/du', ['-sk', path], { timeout: 60_000 }, (_err, stdout) => {
        const kb = parseInt(stdout?.toString().split(/\s+/)[0] ?? '', 10)
        resolve(Number.isFinite(kb) ? kb * 1024 : 0)
      })
    })
  }
  let total = 0
  const walk = async (dir: string): Promise<void> => {
    let entries: import('node:fs').Dirent[]
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    await Promise.all(
      entries.map(async (e) => {
        const p = join(dir, e.name)
        if (e.isDirectory()) return walk(p)
        if (e.isFile()) total += (await lstat(p).catch(() => null))?.size ?? 0
      })
    )
  }
  await walk(path)
  return total
}
