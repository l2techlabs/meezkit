import { describe, expect, it } from 'vitest'
import { compareVersions, cycleFor, isStable, satisfies } from '../src/shared/versions'
import type { SupportCycle } from '../src/shared/types'

describe('isStable', () => {
  it.each([
    '3.13.2',
    '22.11.0',
    'v18.20.4',
    '3.50.2',
    '1.27.4',
    'temurin-21.0.1+12.0.LTS',
    'truffleruby-24.0.0',
    'jruby-9.4.8.0',
    'openjdk-21',
    '2024.1.0'
  ])('treats %s as a normal release', (v) => {
    expect(isStable(v)).toBe(true)
  })

  it.each([
    '3.16.0a2',
    '3.13.0b1',
    '3.12.0rc1',
    '3.15-dev',
    '4.1-dev',
    '27.0.0-alpha.0.2.0',
    '3.51.0-0.3.pre',
    'openjdk-23-ea',
    'go1.24rc1',
    '1.2.0-beta.1',
    'latest',
    '2.0.0-nightly'
  ])('treats %s as a pre-release', (v) => {
    expect(isStable(v)).toBe(false)
  })
})

describe('compareVersions', () => {
  it('orders numerically, not alphabetically', () => {
    expect(compareVersions('0.10.0', '0.9.3')).toBe(1)
    expect(compareVersions('0.1.0', '0.2.0')).toBe(-1)
  })
  it('ignores a leading v and missing trailing zeros', () => {
    expect(compareVersions('v1.2', '1.2.0')).toBe(0)
  })
  it('detects a newer patch release', () => {
    expect(compareVersions('0.1.1', '0.1.0')).toBe(1)
  })
})

describe('cycleFor', () => {
  const cycle = (name: string): SupportCycle => ({ name, status: 'active', isLts: false })
  const cycles = [cycle('3.1'), cycle('3.13'), cycle('22'), cycle('4.0')]

  it('picks the longest matching release line', () => {
    expect(cycleFor('3.13.2', cycles)?.name).toBe('3.13')
    expect(cycleFor('3.1.4', cycles)?.name).toBe('3.1')
  })
  it('matches Node-style major lines and exact names', () => {
    expect(cycleFor('22.11.0', cycles)?.name).toBe('22')
    expect(cycleFor('4.0', cycles)?.name).toBe('4.0')
  })
  it('returns nothing for an unknown line', () => {
    expect(cycleFor('2.7.18', cycles)).toBeUndefined()
  })
})

describe('satisfies', () => {
  it.each([
    ['3.44.4', '>=3.41.0', true],
    ['3.35.7', '>=3.41.0', false],
    ['3.12.5', '^3.12.2', true],
    ['4.0.0', '^3.12.2', false],
    ['0.4.9', '^0.4.1', true],
    ['0.5.0', '^0.4.1', false],
    ['1.4.9', '~1.4.2', true],
    ['1.5.0', '~1.4.2', false],
    ['3.9.1', '~> 3.2', true],
    ['4.0.0', '~> 3.2', false],
    ['3.10.4', '>=3.8, <3.12', true],
    ['3.12.0', '>= 3.8 < 3.12', false],
    ['20.11.1', '20', true],
    ['201.0.0', '20', false],
    ['18.20.0', '18.x', true],
    ['20.1.0', '^18 || ^20', true],
    ['22.1.0', 'lts/iron', true],
    ['3.44.4', 'stable', true],
    ['temurin-21.0.2', 'temurin-21', true],
    ['v20.1.0', '"20"', true]
  ])('%s meets %s → %s', (version, req, ok) => {
    expect(satisfies(version, req)).toBe(ok)
  })
})
