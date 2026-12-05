// Docker's reclaimable space, measured with `docker system df` and cleared with
// Docker's own prune commands. Volumes are never touched: they hold data.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { HOME, isWin } from '../platform'
import { itemId, run, type Scanner } from './common'

const CANDIDATES = isWin
  ? [join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin', 'docker.exe')]
  : [
      '/usr/local/bin/docker',
      '/opt/homebrew/bin/docker',
      '/usr/bin/docker',
      join(HOME, '.docker', 'bin', 'docker'),
      join(HOME, '.orbstack', 'bin', 'docker'),
      join(HOME, '.rd', 'bin', 'docker'),
      '/Applications/Docker.app/Contents/Resources/bin/docker'
    ]

const UNITS: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }

/** Docker prints decimal sizes: "1.23GB", "512kB", "0B". */
export function parseDockerSize(s: string): number {
  const m = /^\s*([\d.]+)\s*([kKMGT]?B)/.exec(s)
  return m ? Math.round(parseFloat(m[1]) * (UNITS[m[2].toUpperCase()] ?? 0)) : 0
}

/** Reclaimable bytes per type ("Images", "Containers", "Build Cache", …) from `docker system df --format '{{json .}}'`. */
export function parseSystemDf(out: string): Record<string, number> {
  const result: Record<string, number> = {}
  for (const line of out.split('\n')) {
    if (!line.trim()) continue
    try {
      const row = JSON.parse(line) as { Type?: string; Reclaimable?: string }
      if (row.Type) result[row.Type] = parseDockerSize(row.Reclaimable ?? '')
    } catch {
      // not a JSON line
    }
  }
  return result
}

const TARGETS = [
  {
    type: 'Build Cache',
    name: 'Docker build cache',
    args: ['builder', 'prune', '-f'],
    detail: 'Layers cached by docker build. Rebuilt on the next build.',
    recommended: true
  },
  {
    type: 'Images',
    name: 'Unused Docker images',
    args: ['image', 'prune', '-a', '-f'],
    detail: 'Images no container uses. Pulled or built again when needed.',
    recommended: false
  },
  {
    type: 'Containers',
    name: 'Stopped Docker containers',
    args: ['container', 'prune', '-f'],
    detail: 'Containers that aren’t running.',
    warning: 'Files written inside these containers are lost.',
    recommended: false
  }
]

export const scanDocker: Scanner = async (ctx) => {
  const bin = CANDIDATES.find((p) => existsSync(p))
  if (!bin) return 'Docker isn’t installed.'
  ctx.progress('docker system df')
  const df = (): Promise<Record<string, number>> => run(bin, ['system', 'df', '--format', '{{json .}}'], 30_000).then(parseSystemDf)
  let before: Record<string, number>
  try {
    before = await df()
  } catch {
    return 'Docker isn’t running. Start it and scan again.'
  }
  for (const t of TARGETS) {
    ctx.add({
      item: {
        id: itemId('docker', t.type),
        category: 'docker',
        name: t.name,
        icon: 'docker',
        sizeBytes: before[t.type] ?? 0,
        detail: `${t.detail} Cleared with docker ${t.args.slice(0, 2).join(' ')}.`,
        warning: t.warning,
        recommended: t.recommended
      },
      clean: async () => {
        await run(bin, t.args, 600_000)
        const after = await df().catch(() => ({}) as Record<string, number>)
        return Math.max(0, (before[t.type] ?? 0) - (after[t.type] ?? 0))
      }
    })
  }
}
