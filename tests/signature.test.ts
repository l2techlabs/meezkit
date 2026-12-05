import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { RELEASE_PUBLIC_KEY, verifyReleaseSignature } from '../src/main/updateSignature'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const pub = publicKey.export({ type: 'spki', format: 'pem' }).toString()
const sums = 'a6c2305e9ab6  MeezKit-arm64.dmg\n53dfd3ac9055  MeezKit-arm64.zip\n'
const signed = sign(null, Buffer.from(sums), privateKey).toString('base64')

describe('verifyReleaseSignature', () => {
  it('accepts checksums signed with the matching key', () => {
    expect(verifyReleaseSignature(sums, signed, pub)).toBe(true)
    expect(verifyReleaseSignature(sums, signed + '\n', pub)).toBe(true) // trailing newline in the .sig file
  })

  it('rejects checksums that were changed after signing', () => {
    expect(verifyReleaseSignature(sums.replace('a6c2', 'ffff'), signed, pub)).toBe(false)
  })

  it('rejects a signature made with a different key', () => {
    const other = generateKeyPairSync('ed25519').privateKey
    expect(verifyReleaseSignature(sums, sign(null, Buffer.from(sums), other).toString('base64'), pub)).toBe(false)
  })

  it('never throws on garbage input', () => {
    expect(verifyReleaseSignature(sums, 'not base64 at all!!', pub)).toBe(false)
    expect(verifyReleaseSignature(sums, '', pub)).toBe(false)
    expect(verifyReleaseSignature(sums, signed, 'not a key')).toBe(false)
  })

  it('ships a valid Ed25519 public key', () => {
    expect(RELEASE_PUBLIC_KEY).toContain('BEGIN PUBLIC KEY')
    expect(verifyReleaseSignature(sums, signed)).toBe(false) // our test key isn't the release key
  })
})
