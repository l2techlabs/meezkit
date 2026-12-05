import { describe, expect, it } from 'vitest'
import { friendlyError } from '../src/shared/errors'

describe('friendlyError', () => {
  it('explains network failures', () => {
    expect(friendlyError('mise ERROR error sending request for url (https://…): dns error: failed to lookup')).toMatch(/internet/)
    expect(friendlyError('getaddrinfo ENOTFOUND api.github.com')).toMatch(/internet/)
  })

  it('explains untrusted configs and unknown tools', () => {
    expect(friendlyError('mise ERROR Config files in /p/mise.toml are not trusted.')).toMatch(/Trust/)
    expect(friendlyError('mise ERROR no versions found for foo')).toMatch(/doesn’t know/)
  })

  it('explains permission and disk problems', () => {
    expect(friendlyError("EACCES: permission denied, open '/x'")).toMatch(/Permission denied/)
    expect(friendlyError('ENOSPC: no space left on device')).toMatch(/disk is full/)
  })

  it('otherwise keeps mise’s first real line without the prefix', () => {
    expect(
      friendlyError('mise ERROR failed to install python@3.99\nmise ERROR Run with --verbose or MISE_VERBOSE=1 for more information')
    ).toBe('failed to install python@3.99')
  })

  it('shortens very long messages', () => {
    expect(friendlyError('x'.repeat(500)).length).toBeLessThanOrEqual(220)
  })
})
