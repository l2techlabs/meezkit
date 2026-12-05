// Property-based (fuzz) tests: fast-check throws thousands of random inputs at the code
// that handles untrusted text — version strings, mise output, release notes from the
// internet, error messages and update signatures — and checks rules that must always hold.
import { generateKeyPairSync, sign } from 'node:crypto'
import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: { getAllWindows: () => [] } }))
const { appleScriptString } = await import('../src/main/updater')
const { parseRemote, heldBackVersions } = await import('../src/main/miseService')
const { changelogSection } = await import('../src/main/versionInfo')
const { verifyReleaseSignature } = await import('../src/main/updateSignature')
const { compareVersions, isStable } = await import('../src/shared/versions')
const { stripMarkup } = await import('../src/shared/text')
const { friendlyError } = await import('../src/shared/errors')

const RUNS = { numRuns: 500 }
const sign0 = (n: number): number => Math.sign(n) || 0

/** Version-like strings: "1.2.3", "v20.0.0-rc.1", "temurin-21.0.1+12" and junk in between. */
const versionLike = fc.oneof(
  fc.array(fc.nat({ max: 9999 }), { minLength: 1, maxLength: 5 }).map((p) => p.join('.')),
  fc
    .tuple(fc.constantFrom('', 'v'), fc.array(fc.nat({ max: 99 }), { minLength: 1, maxLength: 4 }), fc.constantFrom('', '-rc.1', '-beta', '+12', '-dev'))
    .map(([pre, parts, suffix]) => pre + parts.join('.') + suffix),
  fc.string({ maxLength: 30 })
)

describe('compareVersions (fuzz)', () => {
  it('is antisymmetric and reflexive for any input', () => {
    fc.assert(
      fc.property(versionLike, versionLike, (a, b) => {
        expect(sign0(compareVersions(a, b)) + sign0(compareVersions(b, a))).toBe(0)
        expect(compareVersions(a, a)).toBe(0)
      }),
      RUNS
    )
  })

  it('orders numeric versions like their number tuples', () => {
    const tuple = fc.array(fc.nat({ max: 500 }), { minLength: 3, maxLength: 3 })
    fc.assert(
      fc.property(tuple, tuple, (x, y) => {
        const expected = sign0(x[0] - y[0] || x[1] - y[1] || x[2] - y[2])
        expect(compareVersions(x.join('.'), y.join('.'))).toBe(expected)
      }),
      RUNS
    )
  })

  it('is transitive, so sorting is consistent', () => {
    fc.assert(
      fc.property(versionLike, versionLike, versionLike, (a, b, c) => {
        if (compareVersions(a, b) <= 0 && compareVersions(b, c) <= 0) expect(compareVersions(a, c)).toBeLessThanOrEqual(0)
      }),
      RUNS
    )
  })
})

describe('isStable (fuzz)', () => {
  it('never throws and always answers yes or no', () => {
    fc.assert(fc.property(fc.string(), (v) => typeof isStable(v) === 'boolean'), RUNS)
  })
  it('treats plain numeric versions as stable', () => {
    fc.assert(fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 4 }), (p) => isStable(p.join('.'))), RUNS)
  })
})

describe('stripMarkup (fuzz)', () => {
  const TAG = /<\/?[A-Za-z!][^<>]*>/
  const markupish = fc
    .array(fc.oneof(fc.string({ maxLength: 8 }), fc.constantFrom('<', '>', '</', '<b>', '<!--', '<img src=x onerror=1>', '\\*', '\\<', 'a < b')), { maxLength: 20 })
    .map((parts) => parts.join(''))

  it('never leaves an HTML tag behind', () => {
    fc.assert(fc.property(fc.oneof(fc.string(), markupish), (s) => !TAG.test(stripMarkup(s))), RUNS)
  })
  it('leaves text without markup or escapes untouched', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        fc.pre(!s.includes('<') && !s.includes('\\'))
        expect(stripMarkup(s)).toBe(s)
      }),
      RUNS
    )
  })
})

describe('appleScriptString (fuzz)', () => {
  /** How AppleScript reads a string literal back. */
  const unquote = (lit: string): string => lit.slice(1, -1).replace(/\\(.)/gs, '$1')

  it('round-trips any path, so quotes and backslashes can never break out', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        const lit = appleScriptString(s)
        expect(lit.startsWith('"') && lit.endsWith('"')).toBe(true)
        // Every quote inside the literal is escaped by an odd run of backslashes.
        expect(/(^|[^\\])(\\\\)*"/.test(lit.slice(1, -1))).toBe(false)
        expect(unquote(lit)).toBe(s)
      }),
      RUNS
    )
  })
})

describe('mise output parsers (fuzz)', () => {
  const record = fc.record(
    { version: fc.oneof(fc.string(), fc.integer(), fc.constant(null)), created_at: fc.oneof(fc.string(), fc.constant(undefined)) },
    { requiredKeys: [] }
  )

  it('parseRemote never throws and only returns non-empty strings', () => {
    const input = fc.oneof(fc.string(), fc.array(record).map((r) => JSON.stringify(r)), fc.json())
    fc.assert(
      fc.property(input, (out) => {
        const versions = parseRemote(out, {})
        expect(versions.every((v) => typeof v === 'string' && v.trim() !== '')).toBe(true)
      }),
      RUNS
    )
  })

  it('heldBackVersions only reports versions that mise hid', () => {
    fc.assert(
      fc.property(fc.array(versionLike), fc.array(versionLike), (shown, all) => {
        for (const v of heldBackVersions(shown, all)) {
          expect(all).toContain(v)
          expect(shown).not.toContain(v)
        }
      }),
      RUNS
    )
  })

  it('changelogSection never throws on any changelog', () => {
    const changelog = fc
      .array(fc.oneof(fc.string(), fc.constantFrom('## 1.2.3', '# v1.2.3', '## [1.2.3] - 2026-01-01', '---', '')), { maxLength: 30 })
      .map((lines) => lines.join('\n'))
    fc.assert(
      fc.property(changelog, versionLike, (text, version) => {
        const section = changelogSection(text, version)
        expect(section === null || typeof section === 'string').toBe(true)
      }),
      RUNS
    )
  })
})

describe('friendlyError (fuzz)', () => {
  it('always returns a message', () => {
    fc.assert(fc.property(fc.string(), (raw) => typeof friendlyError(raw) === 'string'), RUNS)
  })
})

describe('verifyReleaseSignature (fuzz)', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()

  it('rejects random signatures without throwing', () => {
    fc.assert(
      fc.property(fc.string(), fc.oneof(fc.base64String(), fc.string()), (data, sig) => {
        expect(verifyReleaseSignature(data, sig)).toBe(false)
        expect(verifyReleaseSignature(data, sig, pem)).toBe(false)
      }),
      RUNS
    )
  })

  it('accepts a real signature and rejects it after any change to the checksums', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.nat(), fc.integer({ min: 1, max: 255 }), (data, at, flip) => {
        const bytes = Buffer.from(data)
        const sig = sign(null, bytes, privateKey).toString('base64')
        expect(verifyReleaseSignature(bytes, sig, pem)).toBe(true)
        const tampered = Buffer.from(bytes)
        tampered[at % tampered.length] ^= flip
        expect(verifyReleaseSignature(tampered, sig, pem)).toBe(false)
      }),
      { numRuns: 200 }
    )
  })
})
