// Renders an HTML file to a PNG with Electron (used for docs/social-preview.png).
// Usage: npx electron scripts/render-image.cjs <input.html> <output.png> <width> <height>
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const [input, output, width, height] = process.argv.slice(-4)

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: Number(width),
    height: Number(height),
    show: false,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true }
  })
  await win.loadFile(path.resolve(input))
  await new Promise((r) => setTimeout(r, 800))
  const image = await win.webContents.capturePage()
  fs.writeFileSync(output, image.toPNG())
  console.log(`Wrote ${output} (${image.getSize().width}x${image.getSize().height})`)
  app.quit()
})
