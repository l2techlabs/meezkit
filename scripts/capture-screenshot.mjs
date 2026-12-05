// Launches the built app with remote debugging and saves a 2x screenshot of the
// Runtimes page. Used by .github/workflows/screenshots.yml on each OS.
// Usage: node scripts/capture-screenshot.mjs <output.png>
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import electronPath from 'electron'

const out = process.argv[2] ?? 'screenshots/runtimes.png'
const PORT = 9333
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const args = ['.', `--remote-debugging-port=${PORT}`]
if (process.platform === 'linux') args.push('--no-sandbox') // CI containers can't use Chromium's user-namespace sandbox
const app = spawn(electronPath, args, { stdio: 'inherit' })

async function pageTarget() {
  for (let i = 0; i < 120; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = list.find((p) => p.type === 'page')
      if (page) return page
    } catch {}
    await sleep(500)
  }
  throw new Error('MeezKit window never appeared')
}

const ws = new WebSocket((await pageTarget()).webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pending = new Map()
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  const resolve = typeof d.id === 'number' ? pending.get(d.id) : undefined
  if (typeof resolve === 'function') {
    pending.delete(d.id)
    resolve(d)
  }
}
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id
    pending.set(i, r)
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value

// Same framing on every OS: 1240×820 window, 2x pixels, dark theme.
await send('Emulation.setDeviceMetricsOverride', { width: 1240, height: 820, deviceScaleFactor: 2, mobile: false })
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })

// Set up shell integration first so the "not set up" banner doesn't cover the page, then reload.
await evaluate('window.meezkit.configureShell().then(() => true)')
await send('Page.reload')
await sleep(1500)
// Cleanup is the first tab; this screenshot is of Runtimes.
await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Runtimes')?.click(); true`)

const ready = await evaluate(`(async () => {
  const t0 = Date.now()
  while (Date.now() - t0 < 120000) {
    const t = document.body.innerText
    if (t.includes('RECOMMENDED') && t.includes('Global')) return true
    await new Promise((r) => setTimeout(r, 500))
  }
  return document.body.innerText.slice(0, 500)
})()`)
if (ready !== true) console.warn('Page not fully ready:', ready)
await sleep(1000)

const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1240, height: 820, scale: 1 } })
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
console.log(`Saved ${out}`)
ws.close()
app.kill()
process.exit(0)
