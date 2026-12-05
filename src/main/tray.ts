// Menu-bar / tray icon with the last scan's result, plus the optional weekly
// "time for a cleanup" reminder.
import { BrowserWindow, Menu, Notification, Tray, app, nativeImage } from 'electron'
import { IPC } from '../shared/types'
import * as store from './configStore'
import { isMac } from './platform'
import { TRAY_ICON_1X, TRAY_ICON_2X, TRAY_ICON_COLOR } from './trayIcon'

let tray: Tray | null = null

/** Same units as the app (1 KB = 1024 bytes). */
const formatBytes = (n: number): string => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = n > 0 ? Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1) : 0
  return `${(n / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`
}

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

function showWindow(): BrowserWindow | undefined {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return undefined
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  return win
}

function scanNow(): void {
  const win = showWindow()
  if (win) win.webContents.send(IPC.trayScan)
  else app.emit('activate')
}

export async function updateTray(): Promise<void> {
  if (!tray) return
  const last = await store.getLastScan()
  const summary = last ? `${formatBytes(last.reclaimableBytes)} reclaimable · scanned ${ago(last.at)}` : 'Not scanned yet'
  tray.setToolTip(`MeezKit — ${summary}`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: summary, enabled: false },
      { type: 'separator' },
      { label: 'Scan Now', click: scanNow },
      { label: 'Open MeezKit', click: () => showWindow() ?? app.emit('activate') },
      { type: 'separator' },
      { label: 'Quit MeezKit', role: 'quit' }
    ])
  )
}

const WEEK = 7 * 86_400_000

async function maybeRemind(): Promise<void> {
  const settings = await store.getCleanerSettings()
  if (!settings.remindWeekly || !Notification.isSupported()) return
  const [last, reminded] = await Promise.all([store.getLastScan(), store.getLastReminder()])
  const since = (iso?: string): number => (iso ? Date.now() - new Date(iso).getTime() : Infinity)
  if (since(last?.at) < WEEK || since(reminded) < WEEK) return
  await store.setLastReminder()
  const n = new Notification({
    title: 'Time for a cleanup?',
    body: last
      ? `Your last scan found ${formatBytes(last.reclaimableBytes)} of developer bloat. Scan again to see what's piled up.`
      : 'MeezKit can find gigabytes of caches, build folders and old SDKs. Run your first scan.'
  })
  n.on('click', scanNow)
  n.show()
}

export function startTray(): void {
  let image = nativeImage.createFromDataURL(TRAY_ICON_COLOR).resize({ width: 16, height: 16, quality: 'best' })
  if (isMac) {
    image = nativeImage.createEmpty()
    image.addRepresentation({ scaleFactor: 1, dataURL: TRAY_ICON_1X })
    image.addRepresentation({ scaleFactor: 2, dataURL: TRAY_ICON_2X })
    image.setTemplateImage(true)
  }
  tray = new Tray(image)
  void updateTray()
  void maybeRemind()
  setInterval(() => void maybeRemind(), 6 * 60 * 60 * 1000).unref()
}
