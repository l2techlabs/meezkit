import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

// A throwaway home folder, created before platform.ts reads it at import time.
const HOME = await vi.hoisted(async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const tmp = process.env.TMPDIR || process.env.TEMP || '/tmp'
  return fs.realpathSync(fs.mkdtempSync(path.join(tmp, 'meezkit-shell-')))
})
vi.mock('node:os', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:os')>()), homedir: () => HOME }))

const { shellTargets, MISE_SHIMS } = await import('../src/main/platform')

const unix = process.platform !== 'win32'
const mac = process.platform === 'darwin'

afterEach(() => vi.unstubAllEnvs())

describe.skipIf(!unix)('shellTargets (macOS & Linux)', () => {
  it('zsh: activation in ~/.zshrc, shims in ~/.zprofile', async () => {
    vi.stubEnv('SHELL', '/bin/zsh')
    const [rc, login] = await shellTargets()
    expect([rc.label, rc.purpose, login.label, login.purpose]).toEqual(['~/.zshrc', 'activate', '~/.zprofile', 'shims'])
    expect(rc.snippet!(null)).toContain('eval "$(mise activate zsh)"')
    expect(login.snippet!(null)).toContain('$HOME/.local/share/mise/shims')
  })

  it('bash: login-shell file on macOS, ~/.bashrc + ~/.profile on Linux', async () => {
    vi.stubEnv('SHELL', '/bin/bash')
    const labels = (await shellTargets()).map((t) => t.label)
    expect(labels).toEqual(mac ? ['~/.bash_profile', '~/.bash_profile'] : ['~/.bashrc', '~/.profile'])
  })

  it('fish: activation in config.fish', async () => {
    vi.stubEnv('SHELL', '/usr/bin/fish')
    const [rc] = await shellTargets()
    expect(rc.label).toBe('~/.config/fish/config.fish')
    expect(rc.snippet!(null)).toContain('mise activate fish | source')
  })

  it('never adds a line twice: its own snippet counts as configured', async () => {
    for (const shell of ['/bin/zsh', '/bin/bash', '/usr/bin/fish']) {
      vi.stubEnv('SHELL', shell)
      for (const t of await shellTargets()) {
        expect(t.isConfigured('')).toBe(false)
        expect(t.isConfigured(t.snippet!(join(HOME, '.local/bin/mise')))).toBe(true)
      }
    }
  })

  it('references mise by path when it is not on the login PATH', async () => {
    vi.stubEnv('SHELL', '/bin/zsh')
    const [rc] = await shellTargets()
    expect(rc.snippet!(join(HOME, '.local/bin/mise'))).toContain('eval "$("$HOME/.local/bin/mise" activate zsh)"')
    expect(rc.snippet!(mac ? '/opt/homebrew/bin/mise' : '/usr/bin/mise')).toContain('eval "$(mise activate zsh)"')
  })

  it('recognises setups written by hand or by mise itself', async () => {
    vi.stubEnv('SHELL', '/bin/zsh')
    const [rc, login] = await shellTargets()
    expect(rc.isConfigured('eval "$(/opt/homebrew/bin/mise activate zsh)"')).toBe(true)
    expect(rc.isConfigured('eval "$(~/.local/bin/mise activate zsh)"')).toBe(true)
    expect(login.isConfigured(`export PATH="${MISE_SHIMS}:$PATH"`)).toBe(true)
  })
})

describe.skipIf(unix)('shellTargets (Windows)', () => {
  it('uses the PowerShell profile and the user PATH', async () => {
    const [profile, path] = await shellTargets()
    expect(profile.id).toBe('pwsh-profile')
    expect(profile.isConfigured(profile.snippet!(null))).toBe(true)
    expect(path.id).toBe('user-path')
    expect(path.file).toBeUndefined()
    expect(path.isConfigured(`C:\\Windows;${MISE_SHIMS}`)).toBe(true)
    expect(path.isConfigured('C:\\Windows')).toBe(false)
  })
})
