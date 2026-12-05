# Changelog

All notable changes to MeezKit are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Projects

- **Runtimes this project uses:** MeezKit reads the version files already in a project and its subfolders (`.nvmrc`, `package.json` engines and `packageManager`, `pubspec.lock`, `.fvmrc`, `go.mod`, `.python-version`, `pyproject.toml`, `.tool-versions`, `.sdkmanrc`, `rust-toolchain` and more) and lists every version they ask for and where.
- **Uses what you already have:** each runtime gets a version picker. It defaults to the newest version already on your computer that meets the project's requirement. A copy from FVM, nvm, pyenv, Homebrew and similar is linked into mise (`mise link`) instead of downloaded again. You can pick any other version, or a download, per project.
- **Set up all:** writes the chosen versions into `mise.toml` in one click. A tool whose subfolders need different versions gets a `mise.toml` in each of those folders.
- **Editor setup:** after pinning, point VS Code (`dart.flutterSdkPath`, `dart.sdkPath`, `python.defaultInterpreterPath`, `go.goroot`, Ruby LSP) and Flutter's `android/local.properties` at the pinned SDK. Files with comments are never rewritten, and settings files committed to Git are flagged.
- **Find Projects:** finds Git repositories with version files in your code folders (Developer, Projects, code…) and adds the ones you pick.
- **Set Up All Projects:** runs every tracked project's setup after one confirmation.
- **Preview before writing:** Set up all shows exactly which `mise.toml` lines it will write, and which versions it links instead of downloading.
- **Outdated pin warning:** when a project's files start asking for a newer version than the one pinned (e.g. after a `pubspec.lock` update), the project shows which file needs what, and Set up all re-pins it.
- **Pin any version:** the pin form now offers every runtime in the mise registry and all its released versions, not only installed ones. Pinning installs the version if it's missing and writes the exact version (`mise use --pin`).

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
