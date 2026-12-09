import { describe, it, expect, vi } from 'vitest'

// Saved keys: stored encrypted, shown masked, and a changed or wrong-key value is refused, not returned.
vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY = 'ab'.repeat(32) })

describe('secrets-crypto', () => {
  it('round-trips a key and never stores it as plain text', async () => {
    const { encrypt, decrypt } = await import('./secrets-crypto')
    const key = 'fake-provider-key-not-a-real-one-1234567890'
    const stored = encrypt(key)
    expect(stored).not.toContain(key)
    expect(stored.split(':')).toHaveLength(3)
    expect(decrypt(stored)).toBe(key)
  })
  it('gives a different stored value each time for the same key', async () => {
    const { encrypt } = await import('./secrets-crypto')
    expect(encrypt('same')).not.toBe(encrypt('same'))
  })
  it('refuses a value that was changed, and one that is not in the format', async () => {
    const { encrypt, decrypt } = await import('./secrets-crypto')
    const [iv, tag, body] = encrypt('secret value').split(':')
    const flipped = Buffer.from(body, 'base64'); flipped[0] ^= 1
    expect(() => decrypt([iv, tag, flipped.toString('base64')].join(':'))).toThrow()
    expect(() => decrypt('not-encrypted')).toThrow()
  })
  it('shows only a masked preview, and nothing of a short secret', async () => {
    const { mask } = await import('./secrets-crypto')
    expect(mask('short')).toBe('••••••••')
    expect(mask('a-medium-length-key')).toMatch(/^•+.{4}$/)
    const long = 'sk-' + 'x'.repeat(40)
    expect(mask(long)).not.toContain('xxxxxxxx')
  })
})
