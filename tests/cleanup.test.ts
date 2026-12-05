import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// A fake home folder with caches and projects. Every env var that could point a
// cache at the real home is redirected into it before the modules load.
const HOME = await vi.hoisted(async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const tmp = process.env.TMPDIR || process.env.TEMP || '/tmp'
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(tmp, 'meezkit-cleanup-')))
  process.env.LOCALAPPDATA = path.join(home, 'AppData', 'Local')
  process.env.APPDATA = path.join(home, 'AppData', 'Roaming')
  process.env.XDG_CACHE_HOME = path.join(home, '.cache')
  process.env.XDG_DATA_HOME = path.join(home, '.local', 'share')
  for (const v of ['GOCACHE', 'CARGO_HOME', 'GRADLE_USER_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT']) delete process.env[v]
  return home
})
vi.mock('node:os', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:os')>()), homedir: () => HOME }))
const trashed: string[] = []
vi.mock('electron', async () => {
  const { renameSync, mkdirSync: mk } = await import('node:fs')
  const { join: j, basename } = await import('node:path')
  return {
    app: { getPath: () => j(HOME, 'appdata') },
    // Moves into a fake Trash so tests can check nothing was deleted outright.
    shell: {
      trashItem: async (p: string) => {
        mk(j(HOME, '.Trash'), { recursive: true })
        renameSync(p, j(HOME, '.Trash', basename(p)))
        trashed.push(p)
      }
    }
  }
})

const { runClean, runScan } = await import('../src/main/cleaner/engine')
const { scanArtifacts } = await import('../src/main/cleaner/artifacts')
const { cacheDefs, scanCaches } = await import('../src/main/cleaner/caches')
const { assertRemovableDir } = await import('../src/main/cleaner/safety')
const { compareVersions } = await import('../src/main/cleaner/common')
const { parseDockerSize, parseSystemDf } = await import('../src/main/cleaner/docker')
const { unavailableDevices } = await import('../src/main/cleaner/xcode')
const { imageOf, gradleVersion } = await import('../src/main/cleaner/android')
const { jetbrainsFolder } = await import('../src/main/cleaner/ide')
const { cleanIgnoreRules, cleanCleanerSettings, getAppearance, setAppearance } = await import('../src/main/configStore')
const { parseAutoremove } = await import('../src/main/cleaner/caches')
const { parsePrunable } = await import('../src/main/cleaner/mise')
const { hfName } = await import('../src/main/cleaner/downloads')
const { parseRuntimes } = await import('../src/main/cleaner/xcode')
const { parseOutdated, parseTasks, parseEnvToml } = await import('../src/main/miseExtras')
const { installerKind } = await import('../src/main/cleaner/installers')
const { plistVersion } = await import('../src/main/cleaner/xcode')
const { listDir, sizeOf, moveToTrash } = await import('../src/main/diskExplorer')
const { execFileSync } = await import('node:child_process')
import type { CleanItem, IgnoreRules, ScanEvent } from '../src/shared/types'

const sender = { isDestroyed: () => true, send: () => {} } as never
const DAY = 86_400_000
const NOW = Date.now()
const NO_RULES: IgnoreRules = { paths: [], categories: [] }
const DEV = join(HOME, 'Developer')

function file(p: string, body = 'x'.repeat(4096)): void {
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, body)
}

/** Sets every entry in the tree (and the folder itself) to `days` ago. */
function age(dir: string, days: number): void {
  const t = new Date(NOW - days * DAY)
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      utimesSync(p, t, t)
    }
    utimesSync(d, t, t)
  }
  walk(dir)
}

function project(name: string, files: string[], artifact: string, days: number): string {
  const dir = join(DEV, name)
  for (const f of files) file(join(dir, f), '{}')
  file(join(dir, artifact, 'pkg', 'index.js'))
  age(dir, days)
  return dir
}

const oldNode = project('old-web', ['package.json'], 'node_modules', 90)
const freshNode = project('fresh-web', ['package.json'], 'node_modules', 2)
const oldRust = project('old-rust', ['Cargo.toml'], 'target', 45)
// A JS project whose "build" folder holds real sources: never a build artifact.
const jsBuild = project('electron-app', ['package.json'], 'build', 90)
// A folder called "target" without Cargo.toml / pom.xml: not an artifact either.
const plainTarget = project('notes', ['README.md'], 'target', 90)
const venvProj = join(DEV, 'py-tool')
file(join(venvProj, 'pyproject.toml'), '')
file(join(venvProj, '.venv', 'pyvenv.cfg'), 'home = /usr/bin')
age(venvProj, 60)

/** Scans only the build-folder category against the fake ~/Developer. */
async function scanBuild(rules = NO_RULES): Promise<{ items: CleanItem[]; events: ScanEvent[] }> {
  const events: ScanEvent[] = []
  const scanners = { artifacts: (ctx: never) => scanArtifacts(ctx, [], { now: NOW, workspaces: [DEV] }) } as never
  const items = await runScan((e) => events.push(e), rules, scanners, ['artifacts'])
  return { items, events }
}

describe('stale build folders', () => {
  it('finds only regenerable folders untouched for 30+ days, streaming them as events', async () => {
    const { items, events } = await scanBuild()
    const paths = items.map((i) => i.path).sort()
    expect(paths).toEqual([join(oldNode, 'node_modules'), join(oldRust, 'target'), join(venvProj, '.venv')].sort())
    expect(paths).not.toContain(join(freshNode, 'node_modules'))
    expect(paths).not.toContain(join(jsBuild, 'build'))
    expect(paths).not.toContain(join(plainTarget, 'target'))
    const node = items.find((i) => i.badge === 'node_modules')!
    expect(node).toMatchObject({ name: 'old-web', detail: 'Back with npm install', recommended: true, category: 'artifacts' })
    expect(events[0]).toEqual({ type: 'start', categories: ['artifacts'] })
    expect(events.filter((e) => e.type === 'items').flatMap((e) => (e.type === 'items' ? e.items : []))).toHaveLength(3)
    expect(events.at(-1)).toEqual({ type: 'done', cancelled: false })
  })

  it('treats a project with recent top-level changes as active', async () => {
    const rust = join(DEV, 'active-rust')
    file(join(rust, 'Cargo.toml'), '')
    file(join(rust, 'target', 'debug', 'x'))
    age(rust, 90)
    utimesSync(join(rust, 'Cargo.toml'), new Date(NOW), new Date(NOW))
    const { items } = await scanBuild()
    expect(items.map((i) => i.path)).not.toContain(join(rust, 'target'))
  })

  it('skips ignored folders and categories', async () => {
    const { items } = await scanBuild({ paths: [oldNode], categories: [] })
    expect(items.map((i) => i.path)).not.toContain(join(oldNode, 'node_modules'))
    // Ignoring something inside an item protects the whole item.
    const inside = await scanBuild({ paths: [join(oldRust, 'target', 'pkg')], categories: [] })
    expect(inside.items.map((i) => i.path)).not.toContain(join(oldRust, 'target'))
    const none = await scanBuild({ paths: [], categories: ['artifacts'] })
    expect(none.items).toEqual([])
  })

  it('cleans only scanned items, re-checking each one first', async () => {
    const { items } = await scanBuild()
    const venv = items.find((i) => i.badge === '.venv')!
    const node = items.find((i) => i.badge === 'node_modules')!
    const rust = items.find((i) => i.badge === 'target')!
    rmSync(join(venv.path!, 'pyvenv.cfg'))

    const events: string[] = []
    const summary = await runClean(['not-an-id', venv.id, node.id, rust.id], sender, (e) => events.push(e.type), {
      paths: [oldRust],
      categories: []
    })
    expect(summary.cleaned).toEqual([node.id])
    expect(summary.freedBytes).toBe(node.sizeBytes)
    expect(Object.fromEntries(summary.failed.map((f) => [f.id, f.error]))).toMatchObject({
      'not-an-id': expect.stringMatching(/latest scan/),
      [venv.id]: expect.stringMatching(/no longer looks like/),
      [rust.id]: expect.stringMatching(/ignore list/)
    })
    expect(existsSync(node.path!)).toBe(false)
    expect(existsSync(join(oldNode, 'package.json'))).toBe(true)
    expect(existsSync(venv.path!)).toBe(true)
    expect(existsSync(rust.path!)).toBe(true)
    expect(events.filter((t) => t === 'item-start')).toHaveLength(4)
  })

  it('moves folders to the Trash when asked', async () => {
    const proj = project('trash-me', ['package.json'], 'node_modules', 120)
    const { items } = await scanBuild()
    const item = items.find((i) => i.path === join(proj, 'node_modules'))!
    const summary = await runClean([item.id], sender, () => {}, NO_RULES, true)
    expect(summary).toMatchObject({ trashed: true, cleaned: [item.id] })
    expect(trashed).toContain(item.path)
    expect(existsSync(join(HOME, '.Trash', 'node_modules', 'pkg', 'index.js'))).toBe(true)
  })

  it('skips build folders with Git-tracked files, nested repos or keys near the top', async () => {
    const tracked = project('tracked-build', ['build.gradle'], 'build', 90)
    execFileSync('git', ['init', '-q'], { cwd: tracked })
    execFileSync('git', ['add', 'build'], { cwd: tracked })
    const keys = project('signed-app', ['build.gradle'], 'build', 90)
    file(join(keys, 'build', 'release.keystore'))
    const nested = project('vendored', ['package.json'], 'node_modules', 90)
    mkdirSync(join(nested, 'node_modules', '.git'))
    // A test certificate deep inside a dependency is normal and doesn't protect node_modules.
    const deep = project('deep-pem', ['package.json'], 'node_modules', 90)
    file(join(deep, 'node_modules', 'some-lib', 'test', 'fixtures', 'key.pem'))
    for (const d of [tracked, keys, nested, deep]) age(d, 90)

    const { items, events } = await scanBuild()
    const paths = items.map((i) => i.path)
    expect(paths).not.toContain(join(tracked, 'build'))
    expect(paths).not.toContain(join(keys, 'build'))
    expect(paths).not.toContain(join(nested, 'node_modules'))
    expect(paths).toContain(join(deep, 'node_modules'))
    const done = events.find((e) => e.type === 'category-done')
    expect(done).toMatchObject({ note: expect.stringMatching(/^3 folders were skipped/) })
  })

  it('rejects a bad selection', async () => {
    await expect(runClean('rm -rf /', sender, () => {}, NO_RULES)).rejects.toThrow(/Invalid/)
    await expect(runClean([42], sender, () => {}, NO_RULES)).rejects.toThrow(/Invalid/)
  })

  it.skipIf(process.platform === 'win32')('never follows or removes symlinked folders', async () => {
    const outside = join(HOME, 'precious')
    file(join(outside, 'keep.txt'))
    const linked = join(DEV, 'linked')
    file(join(linked, 'package.json'), '{}')
    symlinkSync(outside, join(linked, 'node_modules'))
    age(linked, 90)
    const { items } = await scanBuild()
    expect(items.map((i) => i.path)).not.toContain(join(linked, 'node_modules'))
    await expect(assertRemovableDir(join(linked, 'node_modules'), [DEV])).rejects.toThrow(/link/)
    expect(existsSync(join(outside, 'keep.txt'))).toBe(true)
  })
})

describe('safety check', () => {
  it('rejects roots, shallow, relative and outside paths', async () => {
    await expect(assertRemovableDir(DEV, [DEV])).rejects.toThrow()
    await expect(assertRemovableDir('relative/path/here', [DEV])).rejects.toThrow()
    await expect(assertRemovableDir([DEV, '..', 'Developer', 'old-web'].join(sep), [DEV])).rejects.toThrow()
    await expect(assertRemovableDir(join(HOME, 'precious'), [DEV])).rejects.toThrow(/outside/)
  })
})

describe('package-manager caches', () => {
  const npm = cacheDefs().find((d) => d.name === 'npm cache')!.paths[0]
  const pip = cacheDefs().find((d) => d.name === 'pip cache')!.paths[0]
  file(join(npm, 'index-v5', 'a'))
  file(join(pip, 'wheels', 'b'))

  it('only knows cache folders inside the home folder', () => {
    for (const p of cacheDefs().flatMap((d) => d.paths)) expect(p.startsWith(HOME)).toBe(true)
  })

  it('measures existing caches and clears a scanned one', async () => {
    const items = await runScan(() => {}, NO_RULES, { caches: scanCaches } as never, ['caches'])
    // Other tools may create caches in the fake home while scanning (e.g. brew --dry-run on CI).
    expect(items.map((i) => i.path)).toEqual(expect.arrayContaining([npm, pip]))
    for (const i of items) if (i.path) expect(i.path.startsWith(HOME)).toBe(true)
    const item = items.find((i) => i.path === npm)!
    const summary = await runClean([item.id], sender, () => {}, NO_RULES)
    expect(summary.freedBytes).toBe(item.sizeBytes)
    expect(existsSync(npm)).toBe(false)
    expect(existsSync(pip)).toBe(true)
  })
})

describe('parsers', () => {
  it('reads Docker sizes and system df output', () => {
    expect(parseDockerSize('1.5GB')).toBe(1_500_000_000)
    expect(parseDockerSize('512kB')).toBe(512_000)
    expect(parseDockerSize('0B')).toBe(0)
    expect(parseDockerSize('garbage')).toBe(0)
    const df = [
      '{"Active":"2","Reclaimable":"3.2GB (61%)","Size":"5.2GB","TotalCount":"9","Type":"Images"}',
      '{"Active":"0","Reclaimable":"1.1GB","Size":"1.1GB","TotalCount":"40","Type":"Build Cache"}',
      'not json'
    ].join('\n')
    expect(parseSystemDf(df)).toEqual({ Images: 3_200_000_000, 'Build Cache': 1_100_000_000 })
  })

  it('finds unavailable simulators', () => {
    const json = JSON.stringify({
      devices: {
        'com.apple.CoreSimulator.SimRuntime.iOS-16-0': [{ isAvailable: false, dataPath: '/S/Devices/AAA/data' }],
        'com.apple.CoreSimulator.SimRuntime.iOS-18-0': [{ isAvailable: true, dataPath: '/S/Devices/BBB/data' }]
      }
    })
    expect(unavailableDevices(json)).toEqual(['/S/Devices/AAA'])
  })

  it('reads Android and Gradle names', () => {
    expect(imageOf('hw.lcd=1\nimage.sysdir.1=system-images\\android-34\\google_apis\\arm64-v8a\\\n')).toBe('system-images/android-34/google_apis/arm64-v8a')
    expect(imageOf('nothing')).toBeNull()
    expect(gradleVersion('/x/gradle-8.10.2-bin')).toBe('8.10.2')
  })

  it('groups JetBrains cache folders and compares versions', () => {
    expect(jetbrainsFolder('IntelliJIdea2025.2')).toEqual({ product: 'IntelliJIdea', version: '2025.2' })
    expect(jetbrainsFolder('AndroidStudio2024.3')).toEqual({ product: 'AndroidStudio', version: '2024.3' })
    expect(jetbrainsFolder('consentOptions')).toBeNull()
    expect(compareVersions('8.10', '8.9')).toBeGreaterThan(0)
    expect(compareVersions('2024.3', '2025.1')).toBeLessThan(0)
  })

  it('reads mise prune, brew autoremove and simulator runtimes', () => {
    const prune = [
      'mise pruned configuration links [dryrun]',
      'mise node@20.20.2 is prunable: node is required at 22.23.5 by ~/.config/mise/config.toml',
      'mise node@20.20.2 [dryrun]  uninstall',
      'mise npm:prettier@3.0.0 is prunable: unused'
    ].join('\n')
    expect(parsePrunable(prune)).toEqual([
      { tool: 'node', version: '20.20.2' },
      { tool: 'npm:prettier', version: '3.0.0' }
    ])
    expect(parseAutoremove('==> Would autoremove 2 unneeded formulae:\nlibyaml\nopenssl@1.1\n==> Other')).toEqual(['libyaml', 'openssl@1.1'])
    expect(parseAutoremove('nothing to do')).toEqual([])
    const runtimes = JSON.stringify({
      A: { identifier: 'AAA-1', deletable: true, sizeBytes: 9e9, version: '18.6', platformIdentifier: 'com.apple.platform.iphonesimulator', lastUsedAt: '2025-01-01T00:00:00Z' },
      B: { identifier: 'BBB-2', deletable: false, sizeBytes: 1, version: '17.0', platformIdentifier: 'com.apple.platform.iphonesimulator' },
      C: { identifier: 'bad id; rm -rf', deletable: true, sizeBytes: 1 }
    })
    expect(parseRuntimes(runtimes)).toEqual([{ identifier: 'AAA-1', name: 'iOS 18.6', sizeBytes: 9e9, lastUsedAt: '2025-01-01T00:00:00Z' }])
    expect(hfName('/x/hub/models--meta-llama--Llama-3.1-8B')).toBe('meta-llama/Llama-3.1-8B')
  })

  it('reads mise outdated, tasks and env', () => {
    const outdated = JSON.stringify({
      node: { requested: '22', current: '22.1.0', latest: '22.23.5', source: { path: '/p/mise.toml' } },
      python: { requested: '3.13', current: '3.13.18', latest: '3.13.18' }
    })
    expect(parseOutdated(outdated)).toEqual([{ tool: 'node', requested: '22', current: '22.1.0', latest: '22.23.5', source: '/p/mise.toml' }])
    expect(parseOutdated('not json')).toEqual([])
    const tasks = JSON.stringify([
      { name: 'dev', description: 'Start', source: '/p/mise.toml', global: false },
      { name: 'secret', hide: true },
      { name: '--evil', description: '' }
    ])
    expect(parseTasks(tasks)).toEqual([{ name: 'dev', description: 'Start', source: '/p/mise.toml', global: false }])
    expect(parseEnvToml('API_URL = "http://x"\nQUOTE = "a \\"b\\""\nPORT = 3000\n[_]\nfile = ".env"')).toEqual([
      { key: 'API_URL', value: 'http://x' },
      { key: 'QUOTE', value: 'a "b"' },
      { key: 'PORT', value: '3000' }
    ])
  })

  it('recognises installer files and Xcode versions', () => {
    const kind = (n: string): string | undefined => installerKind(n)?.label
    if (process.platform === 'darwin') {
      expect(kind('Docker.dmg')).toBe('Disk image')
      expect(kind('Xcode_16.2.xip')).toBe('Xcode archive')
    }
    expect(kind('Setup-Tool.zip')).toBe('Installer archive')
    expect(kind('photos.zip')).toBeUndefined()
    expect(kind('notes.txt')).toBeUndefined()
    expect(plistVersion('<dict><key>CFBundleShortVersionString</key>\n\t<string>16.2</string></dict>')).toBe('16.2')
    expect(plistVersion('<dict/>')).toBeNull()
  })

  it('saves only known appearance modes', async () => {
    expect(await getAppearance()).toBe('system')
    expect(await setAppearance('dark')).toBe('dark')
    expect(await getAppearance()).toBe('dark')
    await expect(setAppearance('neon')).rejects.toThrow(/Unknown/)
    expect(await getAppearance()).toBe('dark')
  })

  it('fills in cleaner settings safely', () => {
    expect(cleanCleanerSettings(undefined)).toEqual({ useTrash: false, staleDays: 30, scanFolders: [], remindWeekly: false })
    expect(cleanCleanerSettings({ useTrash: true, staleDays: 2, scanFolders: [DEV, 'rel', DEV], remindWeekly: 'yes' })).toEqual({
      useTrash: true,
      staleDays: 7,
      scanFolders: [DEV],
      remindWeekly: false
    })
  })

  it('keeps only valid ignore rules', () => {
    expect(cleanIgnoreRules({ paths: [DEV, 'relative', 3, DEV], categories: ['docker', 'nope'] })).toEqual({
      paths: [DEV],
      categories: ['docker']
    })
    expect(cleanIgnoreRules('junk')).toEqual({ paths: [], categories: [] })
  })
})

describe('disk explorer', () => {
  it('lists, measures and trashes only listed items inside home', async () => {
    const box = join(HOME, 'Box')
    file(join(box, 'big', 'a.bin'))
    file(join(box, 'note.txt'), 'hi')
    const entries = await listDir(box)
    expect(entries.map((e) => e.name).sort()).toEqual(['big', 'note.txt'])
    const big = entries.find((e) => e.name === 'big')!
    expect(big.sizeBytes).toBeNull()
    expect(await sizeOf(big.path)).toBeGreaterThan(0)
    await expect(sizeOf(join(box, 'never-listed'))).rejects.toThrow(/Unknown/)
    await expect(listDir('/')).rejects.toThrow(/home folder/)
    await expect(moveToTrash(HOME)).rejects.toThrow()
    await moveToTrash(big.path)
    expect(existsSync(big.path)).toBe(false)
    expect(trashed).toContain(big.path)
  })
})
