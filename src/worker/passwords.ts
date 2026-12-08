const ITERATIONS = 100_000 // máximo que admite Workers para PBKDF2
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

async function derive(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITERATIONS }, key, 256))
}

export async function hashPassword(password: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  return { salt, hash: hex(await derive(password, salt)) }
}

export async function checkPassword(password: string, stored: { salt: string; hash: string }) {
  const actual = hex(await derive(password, stored.salt))
  let difference = actual.length ^ stored.hash.length
  for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ stored.hash.charCodeAt(i)
  return difference === 0
}
