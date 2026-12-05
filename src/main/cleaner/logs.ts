// Logs and crash reports: apps and tools write them forever and never read them again.
import { basename, join } from 'node:path'
import { HOME, dirSize, isMac, isWin } from '../platform'
import { LOCAL, XDG_STATE, folderEntry, isRealDir, subdirs, type Scanner } from './common'

/** Covered by the IDE caches category already. */
const ELSEWHERE = new Set(['JetBrains', 'Google'])
const MIN_BYTES = 1024 * 1024

export const scanLogs: Scanner = async (ctx) => {
  const folder = async (path: string, fields: Parameters<typeof folderEntry>[3]): Promise<void> => {
    if (ctx.cancelled || !(await isRealDir(path))) return
    ctx.progress(path)
    const size = await dirSize(path)
    if (size >= MIN_BYTES) ctx.add(folderEntry('logs', path, size, fields))
  }

  if (isMac) {
    const logs = join(HOME, 'Library', 'Logs')
    await folder(join(logs, 'DiagnosticReports'), {
      name: 'Crash reports',
      icon: 'logs',
      detail: 'Reports from apps that crashed or hung. Only needed if you’re debugging a crash.',
      recommended: true
    })
    await folder(join(logs, 'CoreSimulator'), {
      name: 'Simulator logs',
      icon: 'xcode',
      detail: 'Logs from iOS simulators.',
      recommended: true
    })
    for (const dir of await subdirs(logs)) {
      const name = basename(dir)
      if (['DiagnosticReports', 'CoreSimulator'].includes(name) || ELSEWHERE.has(name)) continue
      await folder(dir, { name: `${name} logs`, icon: 'logs', detail: 'Log files this app wrote. It starts new ones as needed.', recommended: true })
    }
  } else if (isWin) {
    await folder(join(LOCAL, 'CrashDumps'), {
      name: 'Crash dumps',
      icon: 'logs',
      detail: 'Memory dumps from apps that crashed. Only needed if you’re debugging a crash.',
      recommended: true
    })
  } else {
    await folder(join(XDG_STATE, 'nvim', 'log'), { name: 'Neovim logs', icon: 'logs', detail: 'Neovim and LSP logs.', recommended: true })
  }
}
