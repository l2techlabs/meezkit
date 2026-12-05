// Signs a release's SHA256SUMS.txt with the Ed25519 release key.
// Used by .github/workflows/release.yml; the key comes from the MEEZKIT_SIGNING_KEY secret (PEM, PKCS#8).
// Usage: MEEZKIT_SIGNING_KEY="$(cat key.pem)" node scripts/sign-checksums.mjs release/SHA256SUMS.txt
import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.argv[2]
const pem = process.env.MEEZKIT_SIGNING_KEY
if (!file) throw new Error('Usage: node scripts/sign-checksums.mjs <SHA256SUMS.txt>')
if (!pem) {
  console.error('::error::MEEZKIT_SIGNING_KEY is not set. Add it as a secret of the "release" environment.')
  process.exit(1)
}

const signature = sign(null, readFileSync(file), createPrivateKey(pem)).toString('base64')
writeFileSync(`${file}.sig`, signature + '\n')
console.log(`Signed ${file} → ${file}.sig`)
