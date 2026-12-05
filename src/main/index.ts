import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { augmentProcessPath, cancelAllJobs, resolveMise } from './miseService'
import { registerIpc } from './ipc'
import { getAppearance } from './configStore'
import { startTray } from './tray'
import { cleanupPreviousUpdate, startUpdateChecks } from './updater'

// Must run before any child process is spawned.
augmentProcessPath()
app.setName('MeezKit')

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'MeezKit',
    // macOS: inset traffic lights over a translucent sidebar. Windows/Linux: the standard window frame.
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 18, y: 18 },
          vibrancy: 'sidebar' as const,
          visualEffectState: 'followWindow' as const,
          backgroundColor: '#00000000'
        }
      : {
          autoHideMenuBar: true,
          backgroundColor: nativeTheme.shouldUseDarkColors ? '#171717' : '#ffffff'
        }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Lets the renderer shorten paths to ~ without guessing the home folder.
      additionalArguments: [
        `--meezkit-home=${homedir()}`,
        `--meezkit-version=${app.getVersion()}`,
        `--meezkit-platform=${process.platform}`
      ]
    }
  })

  win.once('ready-to-show', () => win.show())

  // Open external links in the default browser; never navigate the app window away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Windows/Linux paint a solid window background; keep it matching the theme.
nativeTheme.on('updated', () => {
  if (process.platform === 'darwin') return
  for (const w of BrowserWindow.getAllWindows()) w.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#171717' : '#ffffff')
})

app.whenReady().then(async () => {
  // Apply the saved Light/Dark/System choice before the window paints.
  nativeTheme.themeSource = await getAppearance()
  // Packaged builds get the icon from build/icon.icns; show it in the Dock during `npm run dev` too.
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'build/icon.png'))
  registerIpc()
  void resolveMise()
  createWindow()
  startTray()
  startUpdateChecks()
  void cleanupPreviousUpdate()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', cancelAllJobs)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
