<p align="center">
  <img src="build/icon.png" width="128" height="128" alt="MeezKit icon" />
</p>

<h1 align="center">MeezKit</h1>

<p align="center">
  <b>Reclaim gigabytes of developer bloat and manage every language runtime in one clean kit.</b><br />
  <sub>A developer disk cleaner and runtime manager for macOS, Windows and Linux — powered by <a href="https://mise.jdx.dev">mise</a>. By l2techlabs</sub>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey.svg" alt="Platforms: macOS, Windows, Linux" />
  <a href="https://github.com/l2techlabs/meezkit/actions/workflows/ci.yml"><img src="https://github.com/l2techlabs/meezkit/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/l2techlabs/meezkit"><img src="https://api.scorecard.dev/projects/github.com/l2techlabs/meezkit/badge" alt="OpenSSF Scorecard" /></a>
  <a href="https://www.bestpractices.dev/projects/17507"><img src="https://www.bestpractices.dev/projects/17507/badge" alt="OpenSSF Best Practices" /></a>
  <a href="#is-meezkit-safe"><img src="https://slsa.dev/images/gh-badge-level2.svg" alt="SLSA Build Level 2" height="20" /></a>
  <img src="https://img.shields.io/badge/powered%20by-mise-6d5dfc.svg" alt="Powered by mise" />
  <a href="https://github.com/l2techlabs/meezkit/releases/latest"><img src="https://img.shields.io/github/v/release/l2techlabs/meezkit?color=6d5dfc&amp;label=release&amp;cacheSeconds=3600" alt="Latest release" /></a>
</p>

<p align="center">
  <a href="https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-arm64.dmg"><b>⬇ macOS (Apple Silicon)</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-x64.dmg"><b>⬇ macOS (Intel)</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-Setup.exe"><b>⬇ Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-x86_64.AppImage"><b>⬇ Linux</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/l2techlabs/meezkit/releases">All releases</a>
  &nbsp;·&nbsp;
  <a href="https://l2techlabs.github.io/meezkit/">🌐 Website</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-cleanup-light.jpg" /><img src="docs/screenshot-cleanup.jpg" alt="MeezKit Dev Cleaner: 111 GB found across caches, stale build folders, Xcode, Android, IDE caches, AI models, installers and logs" width="900" /></picture>
</p>

<p align="center">
  <img src="docs/screenshot-windows.jpg" alt="MeezKit running on Windows 11" width="49%" />
  <img src="docs/screenshot-linux.jpg" alt="MeezKit running on Linux" width="49%" />
</p>
<p align="center"><sub>Runtimes on Windows and Linux, captured on real machines by the <a href=".github/workflows/screenshots.yml">Screenshots workflow</a>.</sub></p>

MeezKit finds the gigabytes your dev tools leave behind — package-manager caches, `node_modules` and other build folders in projects you haven't touched in a month, and old runtimes from Homebrew, pyenv, nvm and friends — and clears them safely. It's also a visual front end for `mise`: browse and install Python, Ruby, Node.js, Flutter, Go, Java and hundreds of other tools, and pin versions per project. Every command it runs is a real `mise` command, so your terminal and MeezKit always agree.

Built with Electron, React, TypeScript and Tailwind CSS.

---

## Features

### 🧹 Dev Cleaner
**Dev Cleaner** opens first and works even without mise. Click **Scan** and watch it search live: a running total, the folder it's in right now, and a status per category. Then **review** what it found (safe items are pre-selected, anything that loses data is unticked and marked ⚠) and **clean** with a progress ring and a per-item checklist.

| Category | What it finds | How it's cleared |
| --- | --- | --- |
| **Package caches** | npm, pnpm, Yarn, Bun, Deno, pip, uv, Poetry, Conda, Homebrew, CocoaPods, Swift PM, Carthage, Gradle, Cargo, Go, NuGet, Composer, Electron and node-gyp downloads; the Dart pub cache and `~/.m2` (unticked) | The tool's own command where it has one (`brew cleanup -s`, `conda clean --all`, `brew autoremove` for unused Homebrew dependencies); otherwise the cache folder is removed and re-downloaded when needed |
| **Stale build folders** | `node_modules`, `.venv`/`venv`, `target`, `build`, `.dart_tool` and `.gradle` in your projects, `~/Developer`, `~/Projects`, `~/Code` and any folder you add, when nothing in the folder or the project's top level changed for 30 days (configurable) | The row shows the command that brings it back (`npm install`, `flutter pub get`, `cargo build`, `uv sync`…) |
| **mise leftovers** | Tool versions no config uses (what `mise prune` would remove) and mise's download cache | `mise uninstall`, `mise cache clear` |
| **Xcode** (macOS) | DerivedData, old DeviceSupport, Archives (unticked), simulator caches, unavailable simulators, simulator runtimes unused for 6 months, extra Xcode copies like `Xcode_15.4.app` (unticked, moved to the Trash) | `xcrun simctl delete unavailable`, `xcrun simctl runtime delete` |
| **Android & Gradle** | System images no emulator uses, emulator snapshots, old Gradle distributions | Folder removal |
| **Docker** | Build cache, unused images, stopped containers (volumes are never touched) | `docker builder prune`, `docker image prune -a`, `docker container prune` |
| **IDE caches** | Caches of old JetBrains and Android Studio versions, VS Code / Cursor / Windsurf caches | Folder removal |
| **Models & test browsers** | Hugging Face models and datasets, Ollama and LM Studio models (all unticked), Playwright, Puppeteer and Cypress browsers | Folder removal |
| **Installers** | `.dmg`, `.pkg`, `.xip`, `.iso` (macOS), `.msi`/setup `.exe` (Windows), `.deb`/`.rpm` (Linux) and installer `.zip`s in Downloads and Desktop | Always moved to the Trash |
| **Logs & crash reports** | Crash reports, simulator logs and app log folders (macOS), crash dumps (Windows) | Folder removal |
| **Old runtimes** | Python, Ruby, Node, Flutter, Go and Java installed outside mise (details below) | Link into mise, or remove safely |

- **Ignore list:** the 👁 button on any result means "never scan or clean this". Manage the list, and switch whole categories off, in **Settings**.
- **Move to Trash:** a setting sends removed folders to the Trash / Recycle Bin instead of deleting them, so you can put them back.
- **Disk & history:** the start screen shows free space and a chart of what you've freed over time.
- **Disk Explorer:** your home folder's contents sorted by size, measured live. Drill into any folder, show it in Finder, or move it to the Trash.
- **Light & dark:** follows your system, or pick Light or Dark in Settings.
- **Menu bar / tray:** shows the last scan's reclaimable space, with **Scan Now**. Turn on a weekly reminder in Settings.

A build folder is skipped when Git tracks files inside it, or when its top levels hold a nested Git repository or key files (`.pem`, `.keystore`, `.jks`…). A folder only counts as a build folder when its project proves it: `node_modules` needs a `package.json`, `target` a `Cargo.toml` or `pom.xml`, `build` a `pubspec.yaml` or Gradle file, `.venv` a `pyvenv.cfg`. A plain folder that happens to be called `build` is never touched, and symlinks are never followed.

<p align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-scan-light.jpg" /><img src="docs/screenshot-scan.jpg" alt="MeezKit scanning live: 65.6 GB found so far, with a status per category" width="49%" /></picture>
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-disk-light.jpg" /><img src="docs/screenshot-disk.jpg" alt="MeezKit Disk Explorer listing home-folder sizes" width="49%" /></picture>
</p>

### 🧰 Multi-language runtime manager
- Python and Ruby are tracked out of the box, plus any tool mise already manages on your machine.
- **+ Add Runtime** searches the full `mise registry` (1,000+ tools), so adding `node`, `flutter`, `go` or `java` takes one click. Custom backends like `npm:prettier` or `github:owner/repo` work too.
- For each runtime, see installed versions with their install path and a **Global** badge, then **Install**, **Uninstall** or **Set Global** in one click.
- Available versions come from `mise ls-remote`, filtered to stable releases by default, with a toggle to show pre-releases.
- A **Recommended** card shows which version to pick: **Flutter's current stable channel** (read from flutter.dev), **Node's LTS**, or mise's latest stable for everything else. Brand-new releases that mise holds back for a few days are clearly labelled and can be shown with a toggle.

### 🔗 Use what's already on your computer
- Each runtime page has a **Found outside mise** section listing versions installed by FVM, nvm, fnm, Volta, n, nodenv, pyenv, rbenv, RVM, goenv, SDKMAN!, asdf or Homebrew, plus manual Flutter SDK folders.
- **Link to mise** registers one with `mise link`. Nothing is downloaded or copied, and the original tool keeps working. A linked version works like any other: **Set Global** or pin it to projects.
- FVM channel folders like `stable` show their real version, e.g. `3.44.4 · FVM (stable)`.
- **Unlink** removes only the link and never the original files. If the original folder is deleted later, MeezKit shows a **Broken link** and offers to clean it up.

<p align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-linking-light.jpg" /><img src="docs/screenshot-linking.jpg" alt="MeezKit Flutter page with an FVM install linked into mise and the current stable channel recommended" width="820" /></picture>
</p>

### 📖 Version details & release notes
- Click any version, installed or available, to open its details: release date, **support status** (active, security fixes only, or end of life, with dates from [endoflife.date](https://endoflife.date)), LTS name, and for Node, the bundled npm version.
- **Release notes in the app** for Node, Ruby, Deno, Bun and tools installed from GitHub, plus Flutter hotfix notes. Python, Go and Flutter feature releases link to their official notes.
- End-of-life versions get a red **EOL** badge in the list, and installed versions on security-only support are flagged, so outdated runtimes stand out.

### 📁 Projects: one-click mise setup, tasks and env (like `fvm`, for every language)
- **Finds what the project needs:** reads the version files already in the project and its subfolders (`.nvmrc`, `package.json`, `pubspec.lock`, `.fvmrc`, `go.mod`, `.python-version`, `pyproject.toml`, `.tool-versions`, `.sdkmanrc`, `rust-toolchain` and more) and lists every version they ask for, and where.
- **Uses what you already have:** each runtime's picker defaults to the newest version already on your computer that meets the requirement. A copy from FVM, nvm, pyenv or Homebrew is linked into mise instead of downloaded again. You can pick any other version per project.
- **Set up all** writes the chosen versions into `mise.toml` (exact versions, via `mise use --pin`) after showing you the lines it will write. Folders that need different versions each get their own `mise.toml`. **Set Up All Projects** does every tracked project at once.
- **Editor setup** points VS Code (Flutter, Dart, Python, Go, Ruby) and Flutter's `android/local.properties` at the pinned SDK, so the IDE builds with the same version as the terminal.
- When a project's files start asking for a newer version than the one pinned, the project shows which file needs what.
- Pin any version of any tool in the mise registry, and unpin it again. Each tool is labelled **Pinned here** or **Inherited** (from your global config or a parent folder).
- Untrusted configs are detected, with a one-click **Trust** button.
- When a project needs versions that aren't installed yet, **Install missing** runs `mise install` in that folder.

<p align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-projects-light.jpg" /><img src="docs/screenshot-projects.jpg" alt="MeezKit project page listing the Flutter, Node and Python versions a monorepo asks for, with a version picker and Set up all" width="820" /></picture>
</p>

### 🗂️ Legacy runtime scanner
Finds runtimes installed outside mise and shows each one's tool, version, location and size on disk. MeezKit never runs these tools; it only reads their folders.

| Runtime | macOS & Linux | Windows |
| --- | --- | --- |
| Python | python.org `.pkg` (macOS), pyenv, Homebrew `python@*` | python.org installer, pyenv-win, Scoop |
| Ruby | rbenv, RVM, Homebrew `ruby` | RubyInstaller (`C:\Ruby*`), Scoop |
| Node | nvm, fnm, Volta, n, nodenv, Homebrew `node@*` | nvm-windows, fnm, Volta, Scoop |
| Flutter | FVM, Homebrew cask (macOS), manual SDKs (`~/flutter`, `~/development/flutter`, …) | FVM, manual SDKs, Scoop |
| Go | goenv, Go installer (`/usr/local/go`), Homebrew `go` | Go installer (`Program Files\Go`), Scoop |
| Java | SDKMAN!, system JDKs (`/Library/Java`, `/usr/lib/jvm`), Homebrew `openjdk@*` | Oracle, Adoptium, Microsoft, Zulu and Corretto JDKs, Scoop |
| Anything else | asdf; Homebrew `rust`, `deno`, `dart`, `php`, `elixir`, `erlang`, `kotlin` | Scoop `rust`, `deno`, `bun`, `php`, … |

Homebrew is checked in `/opt/homebrew` and `/usr/local` on macOS and in Linuxbrew on Linux. A JDK that's only a symlink to Homebrew's `openjdk` is listed once. Folders that mise has linked are marked **linked in mise**, so you know removing them would break the link. The last scan is saved, so the tab opens instantly with its results. Click **Rescan** to refresh.

Removal is always confirmed first, and it goes the safest way for each source:
- **Folders you own** are deleted directly.
- **Protected folders** use the system's own admin prompt: password / Touch ID on macOS, UAC on Windows, polkit (`pkexec`) on Linux.
- **Homebrew and Scoop installs** are removed with `brew uninstall` / `scoop uninstall`, so the package manager stays consistent and won't remove something another package depends on.


### ⬆️ Updates & 🩺 Doctor
- **Updates** lists newer versions of the tools your configs use (`mise outdated`), with **Upgrade** / **Upgrade all**, and separately the new major versions (`mise upgrade --bump`).
- **Doctor** runs `mise doctor` and summarises it: version, shell integration, config files, plus the full report.

### 🖥️ Live terminal output
Installs, uninstalls and pins stream mise's `stdout`/`stderr` live into a collapsible log drawer, so you can watch downloads and source builds as they happen. Running tasks can be cancelled.

### 🔄 Updates itself
MeezKit checks GitHub Releases when it starts and every few hours. When a new version is out, a banner offers **Update & Restart**. It downloads the right build for your computer, verifies its checksum, installs it and relaunches, with no browser needed. (macOS uses a built-in updater that works without paid Apple signing; Windows and Linux use electron-updater with the NSIS installer, AppImage or `.deb`.) You can also click **Check for updates** in the sidebar.

### ✨ Zero-Terminal setup
- **1-Click Install mise:** if mise isn't installed, MeezKit installs it for you: Homebrew or the official `mise.run` script on macOS and Linux, winget or Scoop on Windows. Progress streams into the log drawer.
- **Terminal & IDE integration:** one button adds mise to your shell (zsh, bash or fish startup files; your PowerShell profile on Windows) and puts mise's shims on `PATH` (`~/.zprofile`, `~/.profile`, or your Windows user PATH), so runtimes you install also work in terminals and VS Code. It checks first, so it never adds duplicate lines.
- **Health check on launch:** a small, dismissible banner appears only when something is missing.

<p align="center">
  <picture><source media="(prefers-color-scheme: light)" srcset="docs/screenshot-onboarding-light.jpg" /><img src="docs/screenshot-onboarding.jpg" alt="MeezKit welcome screen with a 1-Click Install mise button" width="820" /></picture>
</p>

---

## Download

Get the latest build from **[Releases](https://github.com/l2techlabs/meezkit/releases/latest)**, or let the [website](https://l2techlabs.github.io/meezkit/) pick the right one for you:

| Platform | Download | Install |
| --- | --- | --- |
| macOS · Apple Silicon (M1 and later) | [MeezKit-arm64.dmg](https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-arm64.dmg) | Drag **MeezKit** into Applications |
| macOS · Intel | [MeezKit-x64.dmg](https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-x64.dmg) | Drag **MeezKit** into Applications |
| Windows 10/11 · x64 & ARM | [MeezKit-Setup.exe](https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-Setup.exe) | Run the installer (no admin rights needed) |
| Linux · x64 | [AppImage](https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-x86_64.AppImage) · [.deb](https://github.com/l2techlabs/meezkit/releases/latest) | `chmod +x` the AppImage and run it, or `sudo apt install ./MeezKit-amd64.deb` |
| Linux · ARM64 | [AppImage](https://github.com/l2techlabs/meezkit/releases/latest/download/MeezKit-arm64.AppImage) · [.deb](https://github.com/l2techlabs/meezkit/releases/latest) | Same as above |

The first launch shows a security warning because builds aren't code-signed yet. See [Opening an unsigned build](#opening-an-unsigned-build). If `mise` isn't installed, MeezKit offers to install it for you, no terminal needed.

---

## Is MeezKit safe?

MeezKit isn't code-signed by Apple or Microsoft yet (that needs paid developer accounts), so your system warns on first launch. Instead, every release comes with evidence you can check yourself:

| Check | What it tells you | How to see it |
| --- | --- | --- |
| **Open source** | Every line of code is public and reviewable. | This repository |
| **Built by GitHub Actions, not on a laptop** | Installers are built from the tagged commit by the public [Release workflow](.github/workflows/release.yml), and publishing needs a maintainer's approval. | [Actions tab](https://github.com/l2techlabs/meezkit/actions/workflows/release.yml) |
| **Signed build provenance** ([SLSA](https://slsa.dev) Build Level 2) | Cryptographic proof that a file came from that workflow and that exact commit, and wasn't changed since. | `gh attestation verify MeezKit-arm64.dmg --repo l2techlabs/meezkit` |
| **Signed checksums** | `SHA256SUMS.txt` is signed with the MeezKit release key; the macOS updater refuses anything else. | `shasum -a 256 -c SHA256SUMS.txt --ignore-missing` |
| **VirusTotal scan** | Each installer is scanned by about 70 antivirus engines. | Links in each [release's notes](https://github.com/l2techlabs/meezkit/releases/latest) |
| **OpenSSF Scorecard** | An independent rating of the project's security practices. | [Scorecard report](https://scorecard.dev/viewer/?uri=github.com/l2techlabs/meezkit) |
| **OpenSSF Best Practices** (passing) | The project meets the Open Source Security Foundation's best-practices checklist: automated tests, static and dynamic analysis, private vulnerability reporting and secure delivery. | [Badge details](https://www.bestpractices.dev/projects/17507) |
| **Automated code scanning** | CodeQL, secret scanning and Dependabot watch every change. | [Security tab](https://github.com/l2techlabs/meezkit/security) |
| **No tracking** | No analytics or accounts; *About MeezKit* lists everything the app connects to. | In the app |

Unsigned Electron apps occasionally get a false alarm from one or two lesser-known antivirus engines. If that happens, the signed provenance above is the stronger proof that the file is exactly what this repository built. To report a real security problem, see [SECURITY.md](SECURITY.md).

---

## Prerequisites

- **macOS** 12+, **Windows** 10/11, or a 64-bit **Linux** desktop (x64 or ARM64)
- **Node.js 22.12+** and npm, to build from source
- **mise**: no terminal needed. If mise isn't installed, MeezKit offers a **1-Click Install** on first launch and can add mise to your shell and PATH. To set it up by hand instead, follow the [mise getting-started guide](https://mise.jdx.dev/getting-started.html), e.g. `brew install mise` (macOS/Linux) or `winget install jdx.mise` (Windows).

> **Why MeezKit doesn't need your shell config:** apps started from Finder, the Start menu or a desktop launcher don't load your shell startup files. MeezKit looks for the `mise` binary itself (Homebrew, `~/.local/bin`, winget, Scoop, then your login shell). It also adds Homebrew and mise's shims to the PATH it gives each command, so source builds can find libraries like `openssl` and `readline`.

---

## Quickstart

```bash
git clone https://github.com/l2techlabs/meezkit.git
cd meezkit

npm install        # install dependencies
npm run dev        # run MeezKit in development mode with hot reload
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run build      # typecheck + production build into out/
npm run dist:mac   # macOS .dmg and .zip (Apple Silicon + Intel) into dist/
npm run dist:win   # Windows NSIS installer (x64 + ARM64)
npm run dist:linux # Linux AppImage and .deb (x64 + ARM64)
```

`npm run dist:dir` builds just the unpacked app for your current platform, which is quicker for local testing. Each platform's installers are best built on that platform. GitHub Actions does this for every release (see [Releasing](#releasing)).

### Opening an unsigned build

Builds aren't code-signed by Apple or Microsoft yet, so each system warns once on first launch.

#### macOS

Release builds are ad-hoc signed but not notarized by Apple yet. On first launch macOS shows **"MeezKit" Not Opened: Apple could not verify "MeezKit" is free of malware…**. This is expected. Click **Done** (not *Move to Bin*), then:

**macOS 15 Sequoia and later**

1. Open **System Settings → Privacy & Security**.
2. Scroll down to **Security**. Next to *"MeezKit" was blocked to protect your Mac*, click **Open Anyway**.
3. Confirm with your password or Touch ID, then click **Open**.

**macOS 14 Sonoma and earlier:** in Finder, **right-click** (or Control-click) `MeezKit.app` in Applications, choose **Open**, then click **Open** again.

You only need to do this once per install. If you prefer Terminal, removing the download quarantine flag does the same thing:

```bash
xattr -dr com.apple.quarantine /Applications/MeezKit.app
```

#### Windows

Microsoft Defender SmartScreen may show **"Windows protected your PC"**. Click **More info → Run anyway**.

#### Linux

Make the AppImage executable (`chmod +x MeezKit-*.AppImage`) and run it. If it doesn't start, install `libfuse2` (Ubuntu 22.04+: `sudo apt install libfuse2t64` or `libfuse2`), or use the `.deb` instead.

---

## Project structure

```
src/
├── main/                # Electron main process
│   ├── index.ts         # window setup (per-platform title bar, sandbox)
│   ├── ipc.ts           # typed IPC handlers + input validation
│   ├── platform.ts      # everything OS-specific: paths, installers, shell setup, admin prompts
│   ├── miseService.ts   # finds mise, PATH setup, runs commands, streams jobs
│   ├── configStore.ts   # tracked tools & projects (JSON in app userData)
│   ├── legacy/          # legacy runtime scan, linking into mise, safe removal
│   ├── cleaner/         # Dev Cleaner: scan/clean engine and one scanner per category
│   ├── miseExtras.ts    # mise updates, doctor, project tasks and env vars
│   ├── projectScan.ts   # reads a project's version files (.nvmrc, pubspec.lock, go.mod…)
│   ├── ideSetup.ts      # points VS Code and Android Studio at pinned SDKs
│   ├── tray.ts          # menu-bar / tray icon and weekly reminder
│   ├── versionInfo.ts   # support status (endoflife.date) and release notes
│   └── updater.ts       # in-app updates from GitHub Releases
├── preload/             # contextBridge API (context isolation, sandboxed)
├── renderer/            # React + Tailwind UI
└── shared/types.ts      # IPC channel names and types shared by every process
```

MeezKit stores its settings in the app data folder (`~/Library/Application Support/MeezKit` on macOS, `%APPDATA%\MeezKit` on Windows, `~/.config/MeezKit` on Linux): `config.json` for tracked tools, `projects.json` for project folders, and the last cleanup scan. Your runtimes and `mise.toml` files are managed by mise as usual.

## Releasing

Two GitHub Actions workflows live in `.github/workflows/`:

- **CI** (`ci.yml`) lints, runs the unit tests, typechecks, builds and packages the app on macOS, Windows and Linux for every push to `main` and every pull request.
- **Release** (`release.yml`) runs when a version tag is pushed. It builds the macOS DMGs/zips, the Windows installer and the Linux AppImages/`.deb`s, writes `SHA256SUMS.txt`, and uploads everything (plus the `latest*.yml` update files) to the GitHub release for that tag.

To release, bump the version, then push a matching tag:

```bash
npm version 0.1.1 --no-git-tag-version   # updates package.json and package-lock.json
git commit -am "Release v0.1.1" && git tag v0.1.1
git push origin main v0.1.1
```

The workflow refuses to publish if the tag doesn't match `package.json`. You can also re-run it for an existing tag from the **Actions** tab (*Release → Run workflow*).

Release safeguards:

- **Approval:** the publish step runs in the `release` environment, so a maintainer must click **Approve** (Actions → the run → *Review deployments*) before anything is uploaded.
- **Protected tags:** a repository ruleset lets only admins create, move or delete `v*` tags.
- **Protected history:** `main` can't be force-pushed or deleted, by anyone, including admins.
- **Build provenance:** every installer gets a signed GitHub attestation. Verify a download with `gh attestation verify MeezKit-arm64.dmg --repo l2techlabs/meezkit`. The provenance is also attached to the release as `MeezKit-vX.Y.Z.intoto.jsonl`.
- **Least-privilege workflows:** every workflow is read-only by default; only the approved publish job can write.
- **Static analysis:** CodeQL scans the app and the workflows on every push and weekly.
- **Signed checksums:** `SHA256SUMS.txt` is signed with the MeezKit release key (Ed25519, stored as a `release`-environment secret named `MEEZKIT_SIGNING_KEY`). The macOS updater refuses updates whose checksums aren't signed by it.
- **Pinned and current dependencies:** workflows use exact commit hashes, and Dependabot proposes weekly updates for them and the npm packages (including Electron, which ships Chromium security fixes), each checked by CI.

## Security

- The renderer runs with `contextIsolation`, `sandbox` and no Node integration. It can only call the typed functions the preload script exposes.
- Tool names, versions and project paths are validated in the main process before any command runs.
- The cleanup tab can only remove items returned by the latest scan, never an arbitrary path. Before deleting, the main process checks again that the folder is a real directory (not a link) inside a scanned location, that a cache is on its built-in list, and that a build folder still has its project marker.
- No analytics or tracking. **About MeezKit** (click the version in the sidebar) lists every service the app talks to and why.
- Updates are verified before installing (signed checksums on macOS, sha512 on Windows and Linux). See [SECURITY.md](SECURITY.md) for how releases are protected and how to report a vulnerability.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and the [CHANGELOG](CHANGELOG.md) for what's new. Please run `npm run lint` and `npm test` before opening a pull request; CI runs both on macOS, Windows and Linux.

## Credits

Tool logos come from [Simple Icons](https://simpleicons.org) (CC0). All trademarks belong to their owners and are used only to identify each tool.

## License

[MIT](LICENSE) © 2026 [l2techlabs](https://github.com/l2techlabs)

---

<p align="center">Built by <a href="https://github.com/l2techlabs"><b>l2techlabs</b></a></p>
