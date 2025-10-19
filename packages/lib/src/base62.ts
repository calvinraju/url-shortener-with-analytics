import { randomBytes, createHash } from 'crypto';

const BASE62_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * Generate a random base62 encoded string of specified length
 */
export function generateShortCode(length: number = 7): string {
  const bytes = randomBytes(length);
  let result = '';
  
  for (let i = 0; i < length; i++) {
    result += BASE62_CHARS[bytes[i] % 62];
  }
  
  return result;
}

/**
 * Encode a number to base62 string
 */
export function encodeBase62(num: number): string {
  if (num === 0) return BASE62_CHARS[0];
  
  let result = '';
  while (num > 0) {
    result = BASE62_CHARS[num % 62] + result;
    num = Math.floor(num / 62);
  }
  
  return result;
}

/**
 * Decode a base62 string to number
 */
export function decodeBase62(str: string): number {
  let result = 0;
  
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    const value = BASE62_CHARS.indexOf(char);
    if (value === -1) {
      throw new Error(`Invalid base62 character: ${char}`);
    }
    result = result * 62 + value;
  }
  
  return result;
}

/**
 * Generate a deterministic hash for idempotency
 */
export function generateIdempotencyHash(url: string): string {
  const hash = createHash('sha256').update(url).digest();
  // Take first 5 bytes and convert to base62
  let num = 0;
  for (let i = 0; i < 5; i++) {
    num = num * 256 + hash[i];
  }
  return encodeBase62(num);
}

/**
 * Validate a short code format
 */
export function isValidShortCode(code: string): boolean {
  if (!code || code.length < 3 || code.length > 20) {
    return false;
  }
  
  // Check all characters are valid base62
  for (const char of code) {
    if (!BASE62_CHARS.includes(char)) {
      return false;
    }
  }
  
  return true;
}



