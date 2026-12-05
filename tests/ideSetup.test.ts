import { describe, expect, it } from 'vitest'
import { stripJsonc } from '../src/main/ideSetup'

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
