# Changelog

All notable changes to MeezKit are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-05

First public release of MeezKit, for macOS, Windows and Linux.

### Dev Cleaner

- **Scan, review, clean:** live scanning (running total, current folder, status per category), a review step where only safe items are pre-selected, and cleaning with a progress ring and per-item results. Works without mise.
- **Package caches:** npm, pnpm, Yarn, Bun, Deno, pip, uv, Poetry, Conda, Homebrew (plus unused dependencies), CocoaPods, Swift PM, Carthage, Gradle, Cargo, Go, NuGet, Composer, Electron, node-gyp, Dart pub and Maven.
- **Stale build folders:** `node_modules`, `.venv`, `target`, `build`, `.dart_tool` and `.gradle` in projects untouched for 30+ days (configurable). Folders with Git-tracked files, a nested repository or key files are never touched.
- **More categories:** mise leftovers, Xcode (DerivedData, DeviceSupport, archives, simulators, simulator runtimes, extra Xcode copies), Android & Gradle, Docker, IDE caches, AI models and test browsers, installers, logs & crash reports, and runtimes installed outside mise.
- **Ignore list** per item and per category, **Move to Trash** option, and extra scan folders.
- **Disk Explorer:** what's using space in your home folder, biggest first, with drill-down and Move to Trash.
- **Disk space and cleaning history** on the start screen; **menu bar / tray icon** with Scan Now and an optional weekly reminder.

### Runtimes (mise)

- **Runtimes:** install, uninstall and set global versions of Python, Ruby, Node, Flutter, Go, Java and 1,000+ tools from the mise registry, with a recommended version (Flutter's stable channel, Node LTS, or the latest stable).
- **Version details:** release date, support status (active, security fixes only, end of life) and release notes.
- **Found outside mise:** versions installed by FVM, nvm, pyenv, Homebrew, Scoop and others, with one-click **Link to mise**.
- **Projects:** pin tool versions per project, install missing tools, run `mise` tasks and edit environment variables.
- **Updates** (`mise outdated` / `mise upgrade`, including new majors) and **Doctor** (`mise doctor`).
- **Zero-terminal setup:** 1-click mise install and shell / PATH setup.

### App

- **Light / Dark / System theme.**
- **Self-updates** from GitHub Releases, with signed checksums on macOS.
- **Live terminal output** for every command MeezKit runs.

[Unreleased]: https://github.com/l2techlabs/meezkit/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/l2techlabs/meezkit/releases/tag/v0.1.0
