// Verifies that a release's SHA256SUMS.txt was signed by the MeezKit release key.
//
// The Release workflow signs SHA256SUMS.txt with an Ed25519 private key that only
// exists as a GitHub secret of the protected `release` environment (so signing
// needs a maintainer's approval). The app trusts only this public key, so someone
// who can swap release files but doesn't hold the key can't get an update installed.
import { createPublicKey, verify } from 'node:crypto'

/** Public half of the MeezKit release-signing key (Ed25519). */
export const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAwURcsgPVM91zgO2jP4ibVDouBehJIBqn54H5nKatRKY=
-----END PUBLIC KEY-----
`

/**
 * True when `signatureBase64` is a valid Ed25519 signature of `data` for `publicKeyPem`.
 * Never throws: malformed signatures or keys simply don't verify.
 */
export function verifyReleaseSignature(data: string | Buffer, signatureBase64: string, publicKeyPem = RELEASE_PUBLIC_KEY): boolean {
  try {
    const signature = Buffer.from(signatureBase64.trim(), 'base64')
    if (signature.length !== 64) return false
    return verify(null, Buffer.from(data), createPublicKey(publicKeyPem), signature)
  } catch {
    return false
  }
}
