// mise's own leftovers: tool versions no config uses (what `mise prune` would
// remove) and its download cache.
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveMise } from '../miseService'
import { MISE_DATA_DIR, dirSize } from '../platform'
import { isRealDir, itemId, run, runBoth, type Scanner } from './common'

/** tool@version pairs from `mise prune --dry-run` ("mise node@20.20.2 is prunable: …"). */
export function parsePrunable(out: string): { tool: string; version: string }[] {
  const seen = new Set<string>()
  const result: { tool: string; version: string }[] = []
  for (const m of out.matchAll(/^mise (\S+)@(\S+) is prunable/gm)) {
    const key = `${m[1]}@${m[2]}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ tool: m[1], version: m[2] })
  }
  return result
}

export const scanMise: Scanner = async (ctx) => {
  const mise = await resolveMise()
  if (!mise) return 'mise isn’t installed.'

  ctx.progress('mise prune --dry-run')
  const { stdout, stderr } = await runBoth(mise, ['prune', '--dry-run'], 120_000).catch(() => ({ stdout: '', stderr: '' }))
  for (const { tool, version } of parsePrunable(stdout + '\n' + stderr)) {
    if (ctx.cancelled) return
    const dir = join(MISE_DATA_DIR, 'installs', tool.replace(/[:/]/g, '-'), version)
    const st = await lstat(dir).catch(() => null)
    // A `mise link` only points at another tool's folder; removing it frees nothing here.
    if (!st || st.isSymbolicLink() || !st.isDirectory()) continue
    ctx.progress(dir)
    const sizeBytes = await dirSize(dir)
    ctx.add({
      item: {
        id: itemId('mise', `${tool}@${version}`),
        category: 'mise',
        name: `${tool} ${version}`,
        badge: 'unused',
        icon: tool,
        path: dir,
        sizeBytes,
        detail: 'No config file uses this version (what mise prune removes). Removed with mise uninstall.',
        recommended: true
      },
      clean: async () => {
        await run(mise, ['uninstall', `${tool}@${version}`], 300_000)
        return sizeBytes
      }
    })
  }

  const cache = (await run(mise, ['cache', 'path'], 30_000).catch(() => '')).trim()
  if (cache && !ctx.cancelled && (await isRealDir(cache))) {
    ctx.progress(cache)
    const before = await dirSize(cache)
    ctx.add({
      item: {
        id: itemId('mise', cache),
        category: 'mise',
        name: 'mise cache',
        icon: 'mise',
        path: cache,
        sizeBytes: before,
        detail: 'Downloaded archives and version lists. Cleared with mise cache clear.',
        recommended: true
      },
      clean: async () => {
        await run(mise, ['cache', 'clear'], 120_000)
        return Math.max(0, before - ((await isRealDir(cache)) ? await dirSize(cache) : 0))
      }
    })
  }
}
