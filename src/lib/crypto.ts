/**
 * Client-side Web Crypto API utilities:
 * - PBKDF2 (310,000 iterations, SHA-256) for passphrase-based key derivation
 * - AES-GCM (256-bit) for encrypting IndexedDB records & DataChannel payloads
 * - ECDH (P-256) for end-to-end key exchange between WebRTC peers
 * - Canvas-based EXIF metadata stripping for shared photos
 */

const PBKDF2_ITERATIONS = 310_000;

export function isSubtleCryptoAvailable(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined'
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toBufferSource(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function generateSalt(length = 16): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export async function generateMasterKey(): Promise<CryptoKey | null> {
  if (!isSubtleCryptoAvailable()) return null;
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function deriveWrappingKey(
  passphrase: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toBufferSource(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedBlob {
  ciphertext: string;
  iv: string;
}

export async function encryptJson<T>(
  key: CryptoKey,
  data: T
): Promise<EncryptedBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    key,
    encoded
  );

  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  };
}

export async function decryptJson<T>(
  key: CryptoKey,
  blob: EncryptedBlob
): Promise<T> {
  const iv = fromBase64(blob.iv);
  const data = fromBase64(blob.ciphertext);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    key,
    toBufferSource(data)
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as T;
}

export async function wrapMasterKey(
  masterKey: CryptoKey,
  wrappingKey: CryptoKey
): Promise<EncryptedBlob> {
  const raw = await crypto.subtle.exportKey('raw', masterKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    wrappingKey,
    raw
  );
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  };
}

export async function unwrapMasterKey(
  wrapped: EncryptedBlob,
  wrappingKey: CryptoKey
): Promise<CryptoKey> {
  const iv = fromBase64(wrapped.iv);
  const data = fromBase64(wrapped.ciphertext);
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    wrappingKey,
    toBufferSource(data)
  );
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

// --- ECDH P-256 End-to-End Peer Key Exchange ---

export async function generateEcdhKeyPair(): Promise<CryptoKeyPair | null> {
  if (!isSubtleCryptoAvailable()) return null;
  return crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
}

export async function exportPublicKeyJwk(
  publicKey: CryptoKey | null
): Promise<JsonWebKey | undefined> {
  if (!publicKey || !isSubtleCryptoAvailable()) return undefined;
  return crypto.subtle.exportKey('jwk', publicKey);
}

export async function deriveSharedAesKey(
  privateKey: CryptoKey,
  remotePublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const remoteKey = await crypto.subtle.importKey(
    'jwk',
    remotePublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: remoteKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Computes a deterministic 6-digit safety code from both peers' ECDH public keys
 * so users can visually verify there is no MITM on the signaling channel.
 */
export async function computeSafetyCode(
  localJwk: JsonWebKey,
  remoteJwk: JsonWebKey
): Promise<string> {
  const a = `${localJwk.x ?? ''}:${localJwk.y ?? ''}`;
  const b = `${remoteJwk.x ?? ''}:${remoteJwk.y ?? ''}`;
  const combined = [a, b].sort().join('|');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(combined)
  );
  const bytes = new Uint8Array(digest);
  const num =
    ((bytes[0] << 16) | (bytes[1] << 8) | bytes[2]) % 1_000_000;
  return num.toString().padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1-$2');
}

/**
 * Strips EXIF/GPS/camera metadata from an image by re-encoding through Canvas
 * and resizes large photos for fast P2P DataChannel transfer.
 */
export async function stripExifAndCompressImage(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    maxDimension / Math.max(bitmap.width, bitmap.height)
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize image canvas context');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Center-crops and strips EXIF from an avatar image into a tiny square thumbnail (~4-10 KB).
 */
export async function compressSquareAvatar(
  file: File,
  size = 160,
  quality = 0.74
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - side) / 2);
  const sy = Math.floor((bitmap.height - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize image canvas context');
  }
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();

  return canvas.toDataURL('image/jpeg', quality);
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = 'ADDA-';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export function generateId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Derives a deterministic zero-knowledge auth verifier from username + passphrase
 * so the server can authenticate login without ever seeing the raw passphrase.
 */
export async function deriveAuthHash(
  username: string,
  passphrase: string
): Promise<string> {
  const normalized = username.trim().toLowerCase();
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(`talkp2p-zk-auth:${normalized}`),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return toBase64(new Uint8Array(bits));
}

export { toBase64, fromBase64 };
