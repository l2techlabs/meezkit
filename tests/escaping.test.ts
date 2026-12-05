import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: { getAllWindows: () => [] } }))
const { appleScriptString } = await import('../src/main/updater')
const { stripMarkup: clean } = await import('../src/shared/text')

describe('appleScriptString', () => {
  it('wraps text in a quoted AppleScript string', () => {
    expect(appleScriptString('/Applications/MeezKit.app')).toBe('"/Applications/MeezKit.app"')
  })
  it('escapes backslashes before quotes, so neither can break out', () => {
    expect(appleScriptString('a"b')).toBe('"a\\"b"')
    expect(appleScriptString('a\\b')).toBe('"a\\\\b"')
    expect(appleScriptString('a\\"b')).toBe('"a\\\\\\"b"')
  })
})

describe('stripMarkup (release notes)', () => {
  it('removes HTML tags but keeps their text', () => {
    expect(clean('<details><summary>Hi</summary>there</details>')).toBe('Hithere')
  })
  it('leaves no tag fragments behind, even when nested', () => {
    expect(clean('<<b>script>alert(1)<</b>/script>')).not.toMatch(/<\w/)
  })
  it('keeps text that merely uses < and > symbols', () => {
    expect(clean('a < b and c > d')).toBe('a < b and c > d')
  })
  it('unescapes Markdown backslash escapes', () => {
    expect(clean('\\[`abc`\\]')).toBe('[`abc`]')
  })
})
