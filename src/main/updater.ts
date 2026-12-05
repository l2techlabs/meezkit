// In-app updates from GitHub Releases.
//
// Windows & Linux: electron-updater (NSIS installer / AppImage / .deb), which
// works without paid code signing.
//
// macOS: electron-updater can't be used — it goes through Squirrel.Mac, which
// only accepts Developer ID–signed apps, and MeezKit builds are ad-hoc signed.
// So this downloads the release .zip, checks its SHA-256 against the release's
// SHA256SUMS.txt — itself signed with the release key (see updateSignature.ts) — and
// its bundle id/version, swaps the .app in place and relaunches.
import { app, BrowserWindow, type WebContents } from 'electron'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { access, constants, mkdtemp, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { IPC, type UpdateEvent, type UpdateInfo } from '../shared/types'
import { compareVersions } from '../shared/versions'
import { verifyReleaseSignature } from './updateSignature'

const REPO = 'l2techlabs/meezkit'
const BUNDLE_ID = 'com.l2techlabs.meezkit'
const CHECK_EVERY = 6 * 60 * 60_000

interface Release {
  tag_name: string
  html_url: string
  published_at?: string
  draft: boolean
  prerelease: boolean
  assets: { name: string; browser_download_url: string; size: number }[]
}


async function latestRelease(): Promise<Release> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'MeezKit' },
    signal: AbortSignal.timeout(15_000)
  })
  if (!res.ok) throw new Error(`Couldn’t check for updates (GitHub returned ${res.status}).`)
  return (await res.json()) as Release
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const release = await latestRelease()
  const latestVersion = release.tag_name.replace(/^v/, '')
  const currentVersion = app.getVersion()
  return {
    currentVersion,
    latestVersion,
    available: !release.draft && !release.prerelease && compareVersions(latestVersion, currentVersion) > 0,
    url: release.html_url,
    publishedAt: release.published_at
  }
}

function broadcast(e: UpdateEvent, to?: WebContents): void {
  const targets = to ? [to] : BrowserWindow.getAllWindows().map((w) => w.webContents)
  for (const wc of targets) if (!wc.isDestroyed()) wc.send(IPC.updateEvent, e)
}

/** Checks shortly after launch and then every few hours; tells the UI when an update exists. */
export function startUpdateChecks(): void {
  const check = (): void => {
    checkForUpdate()
      .then((info) => info.available && broadcast({ type: 'available', info }))
      .catch(() => {
        // offline or rate-limited: try again next time
      })
  }
  setTimeout(check, 8_000)
  setInterval(check, CHECK_EVERY)
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolveRun, reject) => {
    execFile(cmd, args, { timeout: 120_000 }, (err, stdout, stderr) =>
      err ? reject(new Error((stderr?.toString() || err.message).trim())) : resolveRun(stdout.toString().trim())
    )
  })
}

async function canWrite(path: string): Promise<boolean> {
  try {
    await access(path, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** Windows/Linux: download and run the platform installer via electron-updater. */
async function installWithElectronUpdater(sender: WebContents): Promise<void> {
  if (process.platform === 'linux' && !process.env.APPIMAGE && !existsSync(join(process.resourcesPath, 'package-type'))) {
    throw new Error('This copy of MeezKit can’t update itself. Download the latest AppImage or .deb from the website.')
  }
  const { autoUpdater } = await import('electron-updater')
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  const onProgress = (p: { percent: number }): void =>
    broadcast({ type: 'progress', phase: 'downloading', percent: Math.floor(p.percent) }, sender)
  autoUpdater.on('download-progress', onProgress)
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result?.isUpdateAvailable) throw new Error('You already have the latest version.')
    await autoUpdater.downloadUpdate() // verifies the sha512 from latest.yml
    broadcast({ type: 'progress', phase: 'restarting' }, sender)
    // Silent install, then relaunch MeezKit.
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 300)
  } finally {
    autoUpdater.removeListener('download-progress', onProgress)
  }
}

export async function installUpdate(sender: WebContents): Promise<void> {
  if (!app.isPackaged) throw new Error('Updates only work in the installed app, not in development mode.')
  if (process.platform !== 'darwin') return installWithElectronUpdater(sender)

  // …/MeezKit.app/Contents/MacOS/MeezKit → …/MeezKit.app
  const bundle = resolve(app.getPath('exe'), '../../..')
  if (!bundle.endsWith('.app')) throw new Error('Couldn’t locate MeezKit.app.')
  if (bundle.includes('/AppTranslocation/')) {
    throw new Error('macOS is running MeezKit from a temporary location. Move MeezKit to your Applications folder, reopen it, then update.')
  }

  const release = await latestRelease()
  const version = release.tag_name.replace(/^v/, '')
  if (compareVersions(version, app.getVersion()) <= 0) throw new Error('You already have the latest version.')

  const assetName = `MeezKit-${process.arch === 'arm64' ? 'arm64' : 'x64'}.zip`
  const asset = release.assets.find((a) => a.name === assetName)
  const sums = release.assets.find((a) => a.name === 'SHA256SUMS.txt')
  const sumsSig = release.assets.find((a) => a.name === 'SHA256SUMS.txt.sig')
  if (!asset || !sums || !sumsSig) {
    throw new Error(`The ${version} release is missing ${!asset ? assetName : !sums ? 'SHA256SUMS.txt' : 'its signature (SHA256SUMS.txt.sig)'}.`)
  }

  const work = await mkdtemp(join(tmpdir(), 'meezkit-update-'))
  const cleanup: string[] = [work]
  try {
    // 1. Download with progress
    const zip = join(work, assetName)
    const res = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(15 * 60_000) })
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}).`)
    const total = Number(res.headers.get('content-length')) || asset.size
    let received = 0
    let lastPercent = -1
    const hash = createHash('sha256')
    const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
    body.on('data', (chunk: Buffer) => {
      received += chunk.length
      hash.update(chunk)
      const percent = total ? Math.floor((received / total) * 100) : undefined
      if (percent !== lastPercent) {
        lastPercent = percent ?? -1
        broadcast({ type: 'progress', phase: 'downloading', percent }, sender)
      }
    })
    await pipeline(body, createWriteStream(zip))

    // 2. Verify the checksum published with the release
    broadcast({ type: 'progress', phase: 'verifying' }, sender)
    const [sumsText, sumsSignature] = await Promise.all(
      [sums, sumsSig].map(async (a) => (await fetch(a.browser_download_url, { signal: AbortSignal.timeout(30_000) })).text())
    )
    // Only trust checksums signed with the MeezKit release key.
    if (!verifyReleaseSignature(sumsText, sumsSignature)) {
      throw new Error('This update isn’t signed by the MeezKit release key, so it wasn’t installed.')
    }
    const expected = sumsText
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .find((parts) => parts[1] === assetName)?.[0]
    if (!expected || expected !== hash.digest('hex')) throw new Error('The download didn’t match its published checksum, so it wasn’t installed.')

    // 3. Unpack and make sure it really is a newer MeezKit. When MeezKit's folder is writable,
    //    unpack right next to it so the swap below is a same-volume rename.
    broadcast({ type: 'progress', phase: 'installing' }, sender)
    const writable = (await canWrite(dirname(bundle))) && (await canWrite(bundle))
    const unpacked = writable ? await mkdtemp(join(dirname(bundle), '.MeezKit-update-')) : join(work, 'unpacked')
    cleanup.push(unpacked)
    await run('/usr/bin/ditto', ['-x', '-k', zip, unpacked])
    const newApp = join(unpacked, 'MeezKit.app')
    const plist = join(newApp, 'Contents/Info.plist')
    const [id, newVersion] = await Promise.all([
      run('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', plist]),
      run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist])
    ])
    if (id !== BUNDLE_ID || newVersion !== version) throw new Error('The downloaded app isn’t the expected MeezKit build.')
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', newApp])

    // 4. Swap the bundles. A running app can be moved on macOS; it keeps running from the old files.
    const old = `${bundle}.previous`
    if (writable) {
      await rm(old, { recursive: true, force: true })
      await rename(bundle, old)
      try {
        await rename(newApp, bundle)
      } catch (err) {
        await rename(old, bundle).catch(() => undefined) // put the current version back
        throw err
      }
      await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', bundle]).catch(() => undefined)
    } else {
      // e.g. /Applications owned by another admin: ask for permission with the native prompt.
      // Every path goes through AppleScript's `quoted form of`, so nothing is interpreted by the shell.
      const q = (path: string): string => `quoted form of ${appleScriptString(path)}`
      const script =
        `do shell script "/bin/rm -rf " & ${q(old)} & " && /bin/mv " & ${q(bundle)} & " " & ${q(old)} & ` +
        `" && /bin/mv " & ${q(newApp)} & " " & ${q(bundle)} with administrator privileges`
      await run('/usr/bin/osascript', ['-e', script]).catch((e: Error) => {
        throw new Error(/-128|User canceled/i.test(e.message) ? 'Update cancelled.' : e.message)
      })
    }

    // 5. Relaunch. app.relaunch() starts the same path again once this process exits,
    //    which is now the new version. The old copy is removed on the next launch.
    broadcast({ type: 'progress', phase: 'restarting' }, sender)
    await Promise.all(cleanup.map((p) => rm(p, { recursive: true, force: true }).catch(() => undefined)))
    app.relaunch()
    setTimeout(() => app.quit(), 300)
  } catch (err) {
    await Promise.all(cleanup.map((p) => rm(p, { recursive: true, force: true }).catch(() => undefined)))
    throw err
  }
}

/** An AppleScript string literal: backslashes and double quotes escaped. */
export function appleScriptString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** macOS: deletes the copy a previous self-update moved aside (MeezKit.app.previous). */
export async function cleanupPreviousUpdate(): Promise<void> {
  if (process.platform !== 'darwin' || !app.isPackaged) return
  const bundle = resolve(app.getPath('exe'), '../../..')
  if (bundle.endsWith('.app')) await rm(`${bundle}.previous`, { recursive: true, force: true }).catch(() => undefined)
}
