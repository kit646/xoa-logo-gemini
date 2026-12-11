const PBKDF2_ITERATIONS = 200_000
const PBKDF2_SALT = 'xlg-pbkdf2-salt-v1'
const IV_LENGTH = 12

function getSubtle(): SubtleCrypto {
  const c = globalThis.crypto
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is not available in this environment')
  }
  return c.subtle
}

export async function computeSyncId(apiKey: string): Promise<string> {
  const subtle = getSubtle()
  const encoded = new TextEncoder().encode(`xlg-id:${apiKey}`)
  const hash = await subtle.digest('SHA-256', encoded)
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function deriveAesKey(apiKey: string): Promise<CryptoKey> {
  const subtle = getSubtle()
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(apiKey),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(PBKDF2_SALT),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\s+/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function encryptJson<T>(data: T, key: CryptoKey): Promise<string> {
  const subtle = getSubtle()
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH))
  const plaintext = new TextEncoder().encode(JSON.stringify(data))
  const ciphertext = new Uint8Array(
    await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext),
  )
  const combined = new Uint8Array(IV_LENGTH + ciphertext.length)
  combined.set(iv, 0)
  combined.set(ciphertext, IV_LENGTH)
  return bytesToBase64(combined)
}

export async function decryptJson<T>(payloadBase64: string, key: CryptoKey): Promise<T> {
  const subtle = getSubtle()
  const combined = base64ToBytes(payloadBase64)
  if (combined.length <= IV_LENGTH) {
    throw new Error('Dữ liệu mã hóa không hợp lệ')
  }
  const iv = combined.subarray(0, IV_LENGTH)
  const ciphertext = combined.subarray(IV_LENGTH)
  const decrypted = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  const jsonText = new TextDecoder().decode(decrypted)
  return JSON.parse(jsonText) as T
}
