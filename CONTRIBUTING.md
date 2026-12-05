# Contributing to MeezKit

Thanks for helping! MeezKit is a desktop GUI for [mise](https://mise.jdx.dev) built with Electron, React, TypeScript and Tailwind CSS. It runs on macOS, Windows and Linux.

## Getting started

```bash
git clone https://github.com/l2techlabs/meezkit.git
cd meezkit
npm install
npm run dev
```

You need Node.js 22.12+ and, to try most features, [mise](https://mise.jdx.dev/getting-started.html) installed.

## Before you open a pull request

```bash
npm run lint   # ESLint, must have no warnings
npm test       # Vitest unit and fuzz tests
npm run build  # typecheck + production build
```

CI runs all three on macOS, Windows and Linux for every pull request.

## Where things live

| Folder | What's there |
| --- | --- |
| `src/main/` | Electron main process: mise commands, platform specifics (`platform.ts`), the cleanup scanner, version info, updates |
| `src/preload/` | The typed bridge between the UI and the main process |
| `src/renderer/` | The React UI |
| `src/shared/` | Types and pure helpers used by both sides |
| `tests/` | Unit tests |
| `docs/` | The website (GitHub Pages) and README images |

## Guidelines

- **Platform-specific code goes in `src/main/platform.ts`** (or behind `isMac` / `isWin` / `isLinux`), so the rest stays shared.
- **Changes come with tests.** New features and bug fixes need a test in `tests/` (version parsing, filters, the scanner's sources, shell setup…). Code that reads untrusted text — mise output, release notes, versions, signatures — also gets a property-based (fuzz) test in `tests/fuzz.test.ts`.
- **Never run a shell command built from user input.** Use `execFile`/`spawn` with an argument list, and validate tool names and versions (see `src/main/ipc.ts`).
- **Windows and Linux help is especially welcome.** The maintainers test on macOS, so reports and fixes from other platforms make a big difference.

## Reporting bugs and ideas

Use the [issue templates](https://github.com/l2techlabs/meezkit/issues/new/choose). For security problems, see [SECURITY.md](SECURITY.md) instead.

By contributing you agree that your work is released under the [MIT License](LICENSE), and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
