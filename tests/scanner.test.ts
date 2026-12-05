import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// A fake home folder full of runtimes installed by other tools.
const HOME = await vi.hoisted(async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const tmp = process.env.TMPDIR || process.env.TEMP || '/tmp'
  return fs.realpathSync(fs.mkdtempSync(path.join(tmp, 'meezkit-scan-')))
})
vi.mock('node:os', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:os')>()), homedir: () => HOME }))
vi.mock('electron', () => ({ app: { getPath: () => join(HOME, 'appdata') } }))

/** Creates an install folder with a bin/<exe> so it looks real. */
function install(rel: string, exe = 'tool'): string {
  const dir = join(HOME, rel)
  mkdirSync(join(dir, 'bin'), { recursive: true })
  writeFileSync(join(dir, 'bin', exe), '#!/bin/sh\n')
  return dir
}
function flutter(rel: string, version: string): string {
  const dir = install(rel, 'flutter')
  mkdirSync(join(dir, 'bin/cache'), { recursive: true })
  writeFileSync(join(dir, 'bin/cache/flutter.version.json'), JSON.stringify({ frameworkVersion: version }))
  return dir
}

install('.pyenv/versions/3.9.18', 'python')
install('.rbenv/versions/3.1.4', 'ruby')
install('.rvm/rubies/ruby-3.2.2', 'ruby')
install('.rvm/rubies/default', 'ruby')
const fvm = flutter('fvm/versions/3.44.4', '3.44.4')
flutter('fvm/versions/stable', '3.44.4')
install('.nvm/versions/node/v20.11.1', 'node')
install('.local/share/fnm/node-versions/v18.19.0/installation', 'node')
install('.volta/tools/image/node/16.20.2', 'node')
install('.asdf/installs/nodejs/20.1.0', 'node')
install('.sdkman/candidates/java/21.0.2-tem', 'java')
mkdirSync(join(HOME, '.sdkman/candidates/java/current'), { recursive: true })
// mise already links one of them
mkdirSync(join(HOME, '.local/share/mise/installs/flutter'), { recursive: true })
symlinkSync(fvm, join(HOME, '.local/share/mise/installs/flutter/3.44.4'))

const { scanLegacy } = await import('../src/main/legacy/scan')

describe.skipIf(process.platform === 'win32')('scanLegacy (macOS & Linux)', async () => {
  // Only look at the fake home; the real machine's Homebrew etc. may show up too.
  const items = (await scanLegacy({ sizes: false })).filter((i) => i.path.startsWith(HOME))
  const find = (source: string, version: string) => items.find((i) => i.source === source && i.version === version)

  it('finds installs from each version manager', () => {
    expect(find('pyenv', '3.9.18')?.tool).toBe('python')
    expect(find('rbenv', '3.1.4')?.tool).toBe('ruby')
    expect(find('nvm', '20.11.1')?.tool).toBe('node')
    expect(find('Volta', '16.20.2')?.tool).toBe('node')
    expect(find('SDKMAN!', '21.0.2-tem')?.tool).toBe('java')
  })

  it('cleans up version names', () => {
    expect(find('RVM', '3.2.2')).toBeDefined() // "ruby-3.2.2" → "3.2.2"
    expect(find('nvm', 'v20.11.1')).toBeUndefined() // leading v dropped
  })

  it('skips alias folders like RVM default and SDKMAN current', () => {
    expect(items.some((i) => i.path.endsWith('/rubies/default'))).toBe(false)
    expect(items.some((i) => i.path.endsWith('/java/current'))).toBe(false)
  })

  it('maps asdf plugin names to mise tool names', () => {
    expect(find('asdf', '20.1.0')?.tool).toBe('node') // asdf calls it "nodejs"
  })

  it('reads the real version behind FVM channel folders', () => {
    const channel = items.find((i) => i.source === 'FVM' && i.path.endsWith('/stable'))
    expect(channel?.version).toBe('3.44.4')
  })

  it('links fnm installs through their installation folder', () => {
    expect(find('fnm', '18.19.0')?.links[0].path).toBe(join(HOME, '.local/share/fnm/node-versions/v18.19.0/installation'))
  })

  it('marks folders that mise links to', () => {
    const linked = items.find((i) => i.source === 'FVM' && i.path === fvm)
    expect(linked?.linkedInMise).toBe(true)
    expect(find('pyenv', '3.9.18')?.linkedInMise).toBe(false)
  })
})
