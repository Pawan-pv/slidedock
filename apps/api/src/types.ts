/** Cloudflare Worker bindings and shared Web Crypto helpers. */

export interface Env {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  META_APP_ID: string;
  META_APP_SECRET: string;
  META_REDIRECT_URI: string;
  R2_PUBLIC_BASE_URL: string;
  WEBHOOK_SECRET: string;
  ALLOWED_ORIGIN: string;
}

/** HMAC-SHA256 as lowercase hex, using only Web Crypto. */
export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(message),
  );
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Length-independent equality so signature checks do not leak via timing. */
export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

function bytesToBinary(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return binary;
}

export function toBase64Url(value: string): string {
  return btoa(bytesToBinary(new TextEncoder().encode(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export async function hasActiveLicense(
  db: D1Database,
  licenseKey: string | null | undefined,
): Promise<boolean> {
  if (!licenseKey) {
    return false;
  }
  const row = await db
    .prepare(
      'SELECT license_key FROM licenses WHERE license_key = ? AND status = ?',
    )
    .bind(licenseKey, 'active')
    .first<{ license_key: string }>();
  return row !== null;
}

/** Reads the license key from either a JSON body or the X-License-Key header. */
export function licenseKeyFrom(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
