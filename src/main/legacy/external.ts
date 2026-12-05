import { lstat, readdir, readlink, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { WebContents } from 'electron'
import type { BrokenLink, ExternalInstall, ExternalInstalls, JobResult, LinkTarget } from '../../shared/types'
import { isInside, listInstalled, streamMise } from '../miseService'
import { MISE_INSTALLS, idFor, normTool, realOrSelf } from './sources'
import { scanLegacy } from './scan'

// Installs found outside mise (Runtimes tab): listing, linking into mise, and broken links.
// ---------- installs found outside mise (Runtimes tab) ----------

const linkTargets = new Map<string, LinkTarget>()

export async function externalInstalls(tool: string): Promise<ExternalInstalls> {
  const [items, installed] = await Promise.all([scanLegacy({ sizes: false }), listInstalled(tool)])
  const installedLinks = new Set(
    await Promise.all(installed.filter((v) => v.linkedTo).map((v) => realOrSelf(v.linkedTo!)))
  )
  const installedVersions = new Set(installed.map((v) => v.version))

  const installs: ExternalInstall[] = []
  const seen = new Set<string>()
  for (const item of items) {
    for (const link of item.links) {
      if (normTool(link.tool) !== tool) continue
      const real = await realOrSelf(link.path)
      if (seen.has(real)) continue
      seen.add(real)
      const id = idFor(`link:${tool}@${link.version}:${link.path}`)
      linkTargets.set(id, { ...link, tool })
      installs.push({
        id,
        tool,
        version: link.version,
        path: link.path,
        // e.g. "FVM (stable)" so channel folders aren't confused with the numbered folder of the same version
        source:
          (item.kind === 'fvm' || item.kind === 'flutter-manual') && basename(item.path) !== link.version
            ? `${item.source} (${basename(item.path)})`
            : item.source,
        status: installedLinks.has(real) ? 'linked' : installedVersions.has(link.version) ? 'version-taken' : 'linkable'
      })
    }
  }

  return { installs, broken: await brokenLinks(tool) }
}

async function brokenLinks(tool: string): Promise<BrokenLink[]> {
  if (tool.includes(':')) return [] // backend-prefixed tools use different install folder names
  const dir = join(MISE_INSTALLS, tool)
  const broken: BrokenLink[] = []
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return []
  }
  for (const name of names) {
    const p = join(dir, name)
    try {
      if (!(await lstat(p)).isSymbolicLink()) continue
      const target = resolve(dir, await readlink(p))
      if (!existsSync(target)) broken.push({ version: name, target })
    } catch {
      // unreadable entry
    }
  }
  return broken
}

export function linkIntoMise(id: string, sender: WebContents): Promise<JobResult> {
  const t = linkTargets.get(id)
  if (!t) throw new Error('Unknown install — refresh and try again.')
  return streamMise(sender, ['link', `${t.tool}@${t.version}`, t.path], {
    label: `Link ${t.tool}@${t.version} into mise`
  })
}

/** Deletes a dangling mise link. Only ever removes a symlink inside mise's installs folder. */
export async function removeBrokenLink(tool: string, version: string): Promise<void> {
  const p = join(MISE_INSTALLS, tool, version)
  if (!isInside(p, MISE_INSTALLS) || p === MISE_INSTALLS) throw new Error('Refusing to touch a path outside mise installs.')
  const st = await lstat(p).catch(() => null)
  if (!st) throw new Error(`mise has no ${tool}@${version} to remove.`)
  if (!st.isSymbolicLink()) throw new Error('This version is a real install, not a link.')
  if (existsSync(resolve(dirname(p), await readlink(p)))) throw new Error('This link still works.')
  await unlink(p)
}

