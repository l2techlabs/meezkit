import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { discoverProjects, hintsFromFile, scanProject, toMiseSpec } from '../src/main/projectScan'

describe('toMiseSpec', () => {
  it.each([
    ['20', '20'],
    ['v20.11.1', '20.11.1'],
    ['3.12.2', '3.12.2'],
    ['^3.12.2', '3'],
    ['^0.4.1', '0.4'],
    ['~1.4.2', '1.4'],
    ['~> 3.2', '3'],
    ['>=3.41.0', 'latest'],
    ['>=1.17.0', 'latest'],
    ['>=3.12.2 <4.0.0', '3'],
    ['>=3.8,<3.12', '3.8'],
    ['18.x', '18'],
    ['==3.11.*', '3.11'],
    ['^18 || ^20', '18'],
    ['lts/iron', 'lts'],
    ['lts/*', 'lts'],
    ['*', 'latest'],
    ['temurin-21.0.2', 'temurin-21.0.2'],
    ['<4', null],
    ['nightly-2024-01-01', 'nightly-2024-01-01'],
    ['file:../sdk', null]
  ])('%s → %s', (raw, spec) => {
    expect(toMiseSpec(raw)).toBe(spec)
  })
})

describe('hintsFromFile', () => {
  it('reads Flutter from pubspec.lock, not Dart', () => {
    const lock = 'packages:\n  foo:\n    version: "1.0.0"\nsdks:\n  dart: ">=3.12.2 <4.0.0"\n  flutter: ">=3.41.0"\n'
    expect(hintsFromFile('pubspec.lock', lock)).toEqual([{ tool: 'flutter', raw: '>=3.41.0' }])
  })

  it('reads Dart only for pure Dart packages', () => {
    const app = 'environment:\n  sdk: ^3.12.2\ndependencies:\n  flutter:\n    sdk: flutter\n'
    const pkg = 'environment:\n  sdk: ^3.5.0\n'
    expect(hintsFromFile('pubspec.yaml', app)).toEqual([])
    expect(hintsFromFile('pubspec.yaml', pkg)).toEqual([{ tool: 'dart', raw: '^3.5.0' }])
  })

  it('reads node and the package manager from package.json', () => {
    const pkg = JSON.stringify({ engines: { node: '>=20' }, packageManager: 'pnpm@9.1.0+sha512.abc' })
    expect(hintsFromFile('package.json', pkg)).toEqual([
      { tool: 'node', raw: '>=20' },
      { tool: 'pnpm', raw: '9.1.0' }
    ])
    expect(hintsFromFile('package.json', '{ not json')).toEqual([])
  })

  it('prefers the go.mod toolchain line', () => {
    expect(hintsFromFile('go.mod', 'module x\n\ngo 1.22\n\ntoolchain go1.22.3\n')).toEqual([{ tool: 'go', raw: '1.22.3' }])
    expect(hintsFromFile('go.mod', 'module x\ngo 1.21\n')).toEqual([{ tool: 'go', raw: '1.21' }])
  })

  it('maps asdf and SDKMAN! names to mise', () => {
    expect(hintsFromFile('.tool-versions', 'nodejs 20.1.0\ngolang 1.22.0 # comment\n')).toEqual([
      { tool: 'node', raw: '20.1.0' },
      { tool: 'go', raw: '1.22.0' }
    ])
    expect(hintsFromFile('.sdkmanrc', 'java=21.0.2-tem\ngradle=8.5\n')).toEqual([
      { tool: 'java', raw: 'temurin-21.0.2' },
      { tool: 'gradle', raw: '8.5' }
    ])
  })

  it('reads single-line version files and FVM config', () => {
    expect(hintsFromFile('.nvmrc', 'lts/iron\n')).toEqual([{ tool: 'node', raw: 'lts/iron' }])
    expect(hintsFromFile('.ruby-version', 'ruby-3.3.0\n')).toEqual([{ tool: 'ruby', raw: '3.3.0' }])
    expect(hintsFromFile('.fvmrc', '{"flutter": "3.24.5"}')).toEqual([{ tool: 'flutter', raw: '3.24.5' }])
    expect(hintsFromFile('pyproject.toml', '[project]\nrequires-python = ">=3.10"\n')).toEqual([
      { tool: 'python', raw: '>=3.10' }
    ])
    expect(hintsFromFile('README.md', '20')).toEqual([])
  })
})

describe('scanProject', () => {
  let root: string
  afterAll(() => rm(root, { recursive: true, force: true }))

  it('finds versions in subfolders, skips dependency folders, and drops Dart when Flutter is used', async () => {
    root = await mkdtemp(join(tmpdir(), 'meezkit-scan-'))
    await mkdir(join(root, 'apps/mobile'), { recursive: true })
    await mkdir(join(root, 'packages/core'), { recursive: true })
    await mkdir(join(root, 'web/node_modules/dep'), { recursive: true })
    await writeFile(join(root, 'apps/mobile/pubspec.lock'), 'sdks:\n  dart: ">=3.5.0 <4.0.0"\n  flutter: ">=3.24.0"\n')
    await writeFile(join(root, 'packages/core/pubspec.yaml'), 'environment:\n  sdk: ^3.5.0\n')
    await writeFile(join(root, 'web/.nvmrc'), '22\n')
    await writeFile(join(root, 'web/node_modules/dep/.nvmrc'), '10\n')

    const found = await scanProject(root)
    expect(found.map((d) => [d.tool, d.spec, d.relDir]).sort()).toEqual([
      ['flutter', 'latest', 'apps/mobile'],
      ['node', '22', 'web']
    ])
  })
})

describe('discoverProjects', () => {
  let home: string
  afterAll(() => rm(home, { recursive: true, force: true }))

  it('lists untracked Git repos with version files, not their subfolders or tracked ones', async () => {
    home = await mkdtemp(join(tmpdir(), 'meezkit-discover-'))
    const code = join(home, 'Developer')
    for (const repo of ['web', 'mobile', 'notes', 'tracked']) await mkdir(join(code, 'team', repo, '.git'), { recursive: true })
    await writeFile(join(code, 'team/web/.nvmrc'), '22\n')
    await writeFile(join(code, 'team/mobile/pubspec.lock'), 'sdks:\n  flutter: ">=3.24.0"\n')
    await mkdir(join(code, 'team/mobile/sub/.git'), { recursive: true })
    await writeFile(join(code, 'team/mobile/sub/.nvmrc'), '20\n')
    await writeFile(join(code, 'team/tracked/.nvmrc'), '22\n')

    const found = await discoverProjects([join(code, 'team/tracked')], [code])
    expect(found.map((p) => [p.path.slice(code.length + 1), p.tools])).toEqual([
      ['team/mobile', ['flutter', 'node']],
      ['team/web', ['node']]
    ])
  })
})
