import { describe, expect, it } from 'vitest'
import { compareVersions, cycleFor, isStable } from '../src/shared/versions'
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
