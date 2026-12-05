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
