import { describe, expect, it } from 'vitest'
import { computeSyncId, decryptJson, deriveAesKey, encryptJson } from './crypto'

describe('crypto module', () => {
  it('derives deterministic syncId from API key and distinct for different keys', async () => {
    const id1a = await computeSyncId('AIza-test-key-1')
    const id1b = await computeSyncId('AIza-test-key-1')
    const id2 = await computeSyncId('AIza-test-key-2')

    expect(id1a).toBe(id1b)
    expect(id1a).toHaveLength(64)
    expect(id1a).not.toBe(id2)
  })

  it('encrypts and decrypts JSON round-trip accurately', async () => {
    const key = await deriveAesKey('AIza-secret-key')
    const payload = {
      id: 'item-1',
      prompt: 'Chú mèo phi hành gia trên sao Hỏa',
      nested: [1, 2, 3],
    }

    const encrypted = await encryptJson(payload, key)
    expect(typeof encrypted).toBe('string')
    expect(encrypted).not.toContain('Chú mèo')

    const decrypted = await decryptJson<typeof payload>(encrypted, key)
    expect(decrypted).toEqual(payload)
  })

  it('fails to decrypt when using a wrong API key', async () => {
    const keyRight = await deriveAesKey('AIza-right-key')
    const keyWrong = await deriveAesKey('AIza-wrong-key')

    const encrypted = await encryptJson({ secret: 'hello' }, keyRight)
    await expect(decryptJson(encrypted, keyWrong)).rejects.toThrow()
  })
})
