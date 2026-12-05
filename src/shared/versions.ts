// Pure version helpers shared by the main process and the UI (covered by tests/versions.test.ts).
import type { SupportCycle } from './types'

/** The release line a version belongs to: the longest cycle name that prefixes it ("3.13.2" → "3.13"). */
export function cycleFor(version: string, cycles: SupportCycle[]): SupportCycle | undefined {
  return cycles
    .filter((c) => version === c.name || version.startsWith(c.name + '.'))
    .sort((a, b) => b.name.length - a.name.length)[0]
}

/** Whole version segments that mark a non-release build ("3.15-dev", "27.0.0-alpha.0", "3.51.0-0.3.pre"). */
const UNSTABLE_TOKEN =
  /^(dev|alpha\d*|beta\d*|rc\d*|pre\d*|preview\d*|nightly|snapshot|canary|ea|master|main|head|edge|latest|next|insiders)$/i

/** Python-style pre-releases glued to the number: 3.16.0a2, 3.13.0b1, 3.12.0rc1, go1.24rc1. */
const GLUED_PRERELEASE = /\d(a|b|rc|alpha|beta|pre)\d+$/i

/**
 * True for a normal release. Splits the version into segments so a tool or
 * vendor name that merely contains "pre" or "head" isn't mistaken for a
 * pre-release (e.g. "temurin-21.0.1+12" or "truffleruby-24.0.0" are stable).
 */
export function isStable(version: string): boolean {
  return !version.split(/[.\-+_~]/).some((part) => UNSTABLE_TOKEN.test(part) || GLUED_PRERELEASE.test(part))
}

/** 1 when a > b, -1 when a < b, 0 when equal ("0.10.0" > "0.9.3", "v1.2" == "1.2.0"). */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] =>
    v
      .replace(/^v/, '')
      .split(/[.-]/)
      .map((n) => parseInt(n, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

const segs = (v: string): number[] => v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10)).filter((n) => !Number.isNaN(n))

/** `1.4.2` → `1.5` style upper bound for `~`/`~>`: drop the last segment, bump the one before it. */
function bumpPrefix(v: string, keep: number): string {
  const p = segs(v).slice(0, Math.max(1, keep))
  p[p.length - 1]++
  return p.join('.')
}

/** True when `version` starts with `prefix` segment by segment ("20" matches "20.11.1", not "201.0"). */
const hasPrefix = (version: string, prefix: string): boolean =>
  version === prefix || version.startsWith(prefix + '.') || version.startsWith(prefix + '-')

/**
 * Whether a concrete version meets a requirement written in a project file
 * (`^3.5.0`, `>=3.8 <3.12`, `~> 3.2`, `18.x`, `20`, `lts/iron`…).
 * Requirements it can't judge (channels, `lts`, odd syntax) count as met.
 */
export function satisfies(version: string, requirement: string): boolean {
  const v = version.replace(/^v(?=\d)/, '')
  return requirement
    .replace(/^(['"])(.*)\1$/, '$2')
    .split('||')
    .some((alt) => {
      const parts = alt.trim().replace(/(>=|<=|==|~>|[<>=^~])\s+/g, '$1').split(/[\s,]+/).filter(Boolean)
      if (!parts.length) return true
      return parts.every((part) => {
        const m = /^(>=|<=|==|~>|[<>=^~])?v?(.*)$/.exec(part)!
        const op = m[1] ?? ''
        const target = m[2].replace(/\.[x*]$/i, '').replace(/^[x*]$/i, '')
        if (!target) return true
        if (!/^\d/.test(target)) return op ? true : hasPrefix(v, target) || !/\d/.test(target)
        if (!/^\d/.test(v)) return true
        const cmp = compareVersions(v, target)
        switch (op) {
          case '>=': return cmp >= 0
          case '>': return cmp > 0
          case '<=': return cmp <= 0
          case '<': return cmp < 0
          case '^': {
            const t = segs(target)
            const upper = t[0] === 0 && t.length > 1 ? `0.${t[1] + 1}` : `${t[0] + 1}`
            return cmp >= 0 && compareVersions(v, upper) < 0
          }
          case '~':
          case '~>':
            return cmp >= 0 && compareVersions(v, bumpPrefix(target, segs(target).length - 1)) < 0
          default: // '', '=', '==': exact, or a prefix like 20 / 3.11
            return hasPrefix(v, target)
        }
      })
    })
}
