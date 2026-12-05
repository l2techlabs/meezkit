# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them privately through GitHub instead:

**[Report a vulnerability](https://github.com/l2techlabs/meezkit/security/advisories/new)**

Include what you found, how to reproduce it, and which version and operating system you used. You'll get a reply within a few days, and a fix is released as soon as possible. We're happy to credit you in the release notes.

## Supported versions

Only the [latest release](https://github.com/l2techlabs/meezkit/releases/latest) gets security fixes. MeezKit updates itself, so staying current is one click.

## How releases are protected

- Installers are built only by the [Release workflow](.github/workflows/release.yml), and publishing needs a maintainer's approval.
- Only admins can create or move `v*` release tags.
- `main` can't be force-pushed or deleted, so published history can't be rewritten.
- Every installer has a signed [build attestation](https://docs.github.com/actions/security-guides/using-artifact-attestations). Check one with:
  ```bash
  gh attestation verify MeezKit-arm64.dmg --repo l2techlabs/meezkit
  ```
  The same provenance is attached to each release as `MeezKit-vX.Y.Z.intoto.jsonl`.
- `SHA256SUMS.txt` is signed with the MeezKit release key (Ed25519), stored as the `MEEZKIT_SIGNING_KEY` secret of the `release` environment. The macOS in-app updater refuses any update whose checksums aren't signed by that key.
- Every installer is uploaded to [VirusTotal](https://www.virustotal.com) when it's released; scan links are at the end of each release's notes.
- The [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/l2techlabs/meezkit) rates the project's security practices weekly, and CodeQL, secret scanning (with push protection) and Dependabot run on every change.
- Builds aren't code-signed by Apple or Microsoft yet, so the first launch shows a system warning (see the README).
