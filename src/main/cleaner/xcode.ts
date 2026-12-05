// Xcode leftovers on macOS: DerivedData, device support files, archives and
// simulators for runtimes that are no longer installed.
import { existsSync } from 'node:fs'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { shell } from 'electron'
import { basename, dirname, join } from 'node:path'
import { HOME, dirSize } from '../platform'
import { compareVersions, folderEntry, isRealDir, itemId, run, subdirs, type Scanner } from './common'

const DEV = join(HOME, 'Library', 'Developer')
const XCODE = join(DEV, 'Xcode')
const DEVICE_SUPPORT = ['iOS', 'watchOS', 'tvOS', 'visionOS', 'macOS']

/** Simulator data folders whose runtime is gone, from `xcrun simctl list devices --json`. */
export function unavailableDevices(json: string): string[] {
  const devices = (JSON.parse(json) as { devices?: Record<string, { isAvailable?: boolean; dataPath?: string }[]> }).devices ?? {}
  return Object.values(devices)
    .flat()
    .filter((d) => d.isAvailable === false && typeof d.dataPath === 'string')
    .map((d) => dirname(d.dataPath!))
}

const PLATFORMS: Record<string, string> = {
  'com.apple.platform.iphonesimulator': 'iOS',
  'com.apple.platform.appletvsimulator': 'tvOS',
  'com.apple.platform.watchsimulator': 'watchOS',
  'com.apple.platform.xrsimulator': 'visionOS'
}

export interface SimRuntime {
  identifier: string
  name: string
  sizeBytes: number
  lastUsedAt?: string
}

/** Deletable simulator runtimes from `xcrun simctl runtime list -j`. */
export function parseRuntimes(json: string): SimRuntime[] {
  const raw = JSON.parse(json) as Record<
    string,
    { identifier?: string; deletable?: boolean; sizeBytes?: number; version?: string; platformIdentifier?: string; lastUsedAt?: string }
  >
  return Object.values(raw)
    .filter((r) => r.deletable && typeof r.identifier === 'string' && /^[\w-]+$/.test(r.identifier))
    .map((r) => ({
      identifier: r.identifier!,
      name: `${PLATFORMS[r.platformIdentifier ?? ''] ?? 'Simulator'} ${r.version ?? ''}`.trim(),
      sizeBytes: r.sizeBytes ?? 0,
      lastUsedAt: r.lastUsedAt
    }))
}

/** CFBundleShortVersionString from an app's Info.plist / version.plist (XML). */
export function plistVersion(xml: string): string | null {
  return /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(xml)?.[1] ?? null
}

/** Extra Xcode copies in /Applications (e.g. Xcode_15.4.app): every one but the active and the newest. */
async function oldXcodes(active: string): Promise<{ path: string; version: string }[]> {
  const names = (await readdir('/Applications').catch(() => [] as string[])).filter((n) => /^Xcode[^/]*\.app$/.test(n))
  const apps = (
    await Promise.all(
      names.map(async (n) => {
        const path = join('/Applications', n)
        const st = await lstat(path).catch(() => null)
        if (!st?.isDirectory() || st.isSymbolicLink()) return null
        const version = plistVersion(await readFile(join(path, 'Contents', 'version.plist'), 'utf8').catch(() => ''))
        return version ? { path, version } : null
      })
    )
  ).filter((a): a is { path: string; version: string } => !!a)
  const newest = [...apps].sort((a, b) => compareVersions(b.version, a.version))[0]
  return apps.filter((a) => a !== newest && !active.startsWith(a.path + '/'))
}

/** True when the selected developer folder is a full Xcode (so `xcrun simctl` won't prompt to install anything). */
async function selectedXcode(): Promise<string> {
  if (!existsSync('/usr/bin/xcode-select')) return ''
  return (await run('/usr/bin/xcode-select', ['-p'], 10_000).catch(() => '')).trim()
}

export const scanXcode: Scanner = async (ctx) => {
  if (!(await isRealDir(DEV))) return 'Xcode isn’t installed.'
  const folder = async (path: string, fields: Parameters<typeof folderEntry>[3]): Promise<void> => {
    if (ctx.cancelled || !(await isRealDir(path))) return
    ctx.progress(path)
    ctx.add(folderEntry('xcode', path, await dirSize(path), fields))
  }

  await folder(join(XCODE, 'DerivedData'), {
    name: 'DerivedData',
    icon: 'xcode',
    detail: 'Build products and indexes. Xcode rebuilds them on the next build.',
    recommended: true
  })
  await folder(join(DEV, 'CoreSimulator', 'Caches'), {
    name: 'Simulator caches',
    icon: 'xcode',
    detail: 'Dyld and runtime caches. Simulators rebuild them on next launch.',
    recommended: true
  })

  for (const os of DEVICE_SUPPORT) {
    const versions = (await subdirs(join(XCODE, `${os} DeviceSupport`))).sort((a, b) => compareVersions(basename(b), basename(a)))
    for (const [i, path] of versions.entries()) {
      await folder(path, {
        name: `${os} ${basename(path)}`,
        badge: 'DeviceSupport',
        icon: 'xcode',
        detail:
          i === 0
            ? 'Debug symbols for your newest device. Copied again when you connect it.'
            : 'Debug symbols for an older OS version. Copied again if you connect a device running it.',
        recommended: i > 0
      })
    }
  }

  await folder(join(XCODE, 'Archives'), {
    name: 'Archives',
    icon: 'xcode',
    detail: 'Builds you archived for distribution.',
    warning: 'Archives hold the dSYMs needed to read crash reports from builds you shipped.',
    recommended: false
  })

  const active = await selectedXcode()
  for (const app of await oldXcodes(active)) {
    if (ctx.cancelled) return
    ctx.progress(app.path)
    const sizeBytes = await dirSize(app.path)
    ctx.add({
      item: {
        id: itemId('xcode', app.path),
        category: 'xcode',
        name: `Xcode ${app.version}`,
        badge: basename(app.path),
        icon: 'xcode',
        path: app.path,
        sizeBytes,
        detail: 'An extra copy of Xcode; a newer one is installed. Moved to the Trash.',
        warning: 'Keep it if a project or CI setup still needs this Xcode version.',
        recommended: false
      },
      clean: async () => {
        const st = await lstat(app.path).catch(() => null)
        if (!st?.isDirectory() || st.isSymbolicLink() || !/^\/Applications\/Xcode[^/]*\.app$/.test(app.path)) throw new Error('Refusing to remove this app.')
        await shell.trashItem(app.path)
        return sizeBytes
      }
    })
  }

  if (ctx.cancelled || !active.includes('.app/Contents/Developer')) return
  ctx.progress('xcrun simctl list devices')
  const dirs = await run('/usr/bin/xcrun', ['simctl', 'list', 'devices', '--json'], 60_000)
    .then(unavailableDevices)
    .catch(() => [] as string[])
  // Simulator runtimes (several GB each); ones unused for 6 months are pre-selected.
  ctx.progress('xcrun simctl runtime list')
  const runtimes = await run('/usr/bin/xcrun', ['simctl', 'runtime', 'list', '-j'], 60_000)
    .then(parseRuntimes)
    .catch(() => [] as SimRuntime[])
  for (const r of runtimes) {
    const stale = !r.lastUsedAt || Date.now() - new Date(r.lastUsedAt).getTime() > 180 * 86_400_000
    ctx.add({
      item: {
        id: itemId('xcode', `runtime:${r.identifier}`),
        category: 'xcode',
        name: `${r.name} simulator runtime`,
        badge: 'runtime',
        icon: 'xcode',
        sizeBytes: r.sizeBytes,
        modifiedAt: r.lastUsedAt,
        detail: 'Removed with xcrun simctl runtime delete. Download it again in Xcode › Settings › Components.',
        warning: stale ? undefined : 'Used in the last 6 months.',
        recommended: stale
      },
      clean: async () => {
        await run('/usr/bin/xcrun', ['simctl', 'runtime', 'delete', r.identifier], 600_000)
        return r.sizeBytes
      }
    })
  }

  if (!dirs.length) return
  const sizeBytes = (await Promise.all(dirs.map((d) => dirSize(d)))).reduce((a, b) => a + b, 0)
  const devices = join(DEV, 'CoreSimulator', 'Devices')
  ctx.add({
    item: {
      id: itemId('xcode', 'simctl-unavailable'),
      category: 'xcode',
      name: 'Unavailable simulators',
      badge: `${dirs.length} device${dirs.length === 1 ? '' : 's'}`,
      icon: 'xcode',
      sizeBytes,
      detail: 'Simulators for runtimes that are no longer installed. Removed with xcrun simctl delete unavailable.',
      recommended: true
    },
    paths: [devices],
    clean: async () => {
      await run('/usr/bin/xcrun', ['simctl', 'delete', 'unavailable'], 300_000)
      return sizeBytes
    }
  })
}
