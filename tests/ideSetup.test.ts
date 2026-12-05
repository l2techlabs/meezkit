import { describe, expect, it } from 'vitest'
import { setProperty, stripJsonc } from '../src/main/ideSetup'

describe('stripJsonc (VS Code settings)', () => {
  it('passes plain JSON through', () => {
    const r = stripJsonc('{ "a": 1 }')
    expect(JSON.parse(r.json)).toEqual({ a: 1 })
    expect(r.hadComments).toBe(false)
  })

  it('removes comments and trailing commas but keeps // inside strings', () => {
    const r = stripJsonc('{\n  // editor\n  "url": "https://x.dev/a", /* note */\n  "list": [1, 2,],\n}\n')
    expect(JSON.parse(r.json)).toEqual({ url: 'https://x.dev/a', list: [1, 2] })
    expect(r.hadComments).toBe(true)
  })

  it('handles escaped quotes in strings', () => {
    expect(JSON.parse(stripJsonc('{ "a": "say \\"hi\\" // not a comment" }').json)).toEqual({ a: 'say "hi" // not a comment' })
  })
})

describe('setProperty (android/local.properties)', () => {
  it('replaces an existing key and keeps the other lines', () => {
    const text = 'sdk.dir=/sdk\nflutter.sdk=/old\nflutter.buildMode=debug\n'
    expect(setProperty(text, 'flutter.sdk', '/new/flutter')).toBe('sdk.dir=/sdk\nflutter.sdk=/new/flutter\nflutter.buildMode=debug\n')
  })

  it('appends a missing key, and escapes Windows paths', () => {
    expect(setProperty('sdk.dir=/sdk', 'flutter.sdk', 'C:\\mise\\flutter')).toBe('sdk.dir=/sdk\nflutter.sdk=C\\:\\\\mise\\\\flutter\n')
  })

  it('matches the key exactly, not as a pattern', () => {
    expect(setProperty('flutterXsdk=/keep\n', 'flutter.sdk', '/x')).toBe('flutterXsdk=/keep\nflutter.sdk=/x\n')
  })
})
