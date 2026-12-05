import { describe, expect, it } from 'vitest'
import { heldBackVersions, parseRemote } from '../src/main/miseService'
import { changelogSection } from '../src/main/versionInfo'

describe('parseRemote (mise ls-remote)', () => {
  it('reads versions and release dates from --json output', () => {
    const dates: Record<string, string> = {}
    const out = JSON.stringify([
      { version: '3.50.0', created_at: '2026-11-01T00:00:00Z' },
      { version: '3.50.1' }
    ])
    expect(parseRemote(out, dates)).toEqual(['3.50.0', '3.50.1'])
    expect(dates).toEqual({ '3.50.0': '2026-11-01T00:00:00Z' })
  })

  it('falls back to plain text for backends without JSON', () => {
    expect(parseRemote('1.0.0\n 1.1.0 \n\n1.2.0\n', {})).toEqual(['1.0.0', '1.1.0', '1.2.0'])
  })
})

describe('changelogSection (Flutter CHANGELOG.md)', () => {
  const changelog = [
    '## Flutter 3.50 Changes',
    '',
    '### [3.50.2](https://github.com/flutter/flutter/releases/tag/3.50.2)',
    '',
    '- Fix A',
    '- Fix B',
    '',
    '### [3.50.1](https://github.com/flutter/flutter/releases/tag/3.50.1)',
    '- Fix C',
    '## Flutter 3.47 Changes',
    '### [3.47.9](https://github.com/flutter/flutter/releases/tag/3.47.9)',
    '- Fix D'
  ].join('\n')

  it('returns the notes for one version, up to the next heading', () => {
    expect(changelogSection(changelog, '3.50.2')).toBe('- Fix A\n- Fix B')
    expect(changelogSection(changelog, '3.50.1')).toBe('- Fix C')
    expect(changelogSection(changelog, '3.47.9')).toBe('- Fix D')
  })

  it('returns null for a version that has no section', () => {
    expect(changelogSection(changelog, '3.44.0')).toBeNull()
  })
})

describe('heldBackVersions (minimum_release_age)', () => {
  it('finds releases mise hides by default', () => {
    expect(heldBackVersions(['3.50.0', '3.50.1'], ['3.50.0', '3.50.1', '3.50.2'])).toEqual(['3.50.2'])
  })
  it('is empty when nothing is held back', () => {
    expect(heldBackVersions(['1.0.0', '1.1.0'], ['1.0.0', '1.1.0'])).toEqual([])
  })
})
