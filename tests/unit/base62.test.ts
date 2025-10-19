import { describe, it, expect } from 'vitest';
import {
  generateShortCode,
  encodeBase62,
  decodeBase62,
  generateIdempotencyHash,
  isValidShortCode,
} from '@urlsa/lib';

describe('base62', () => {
  describe('generateShortCode', () => {
    it('should generate a short code of specified length', () => {
      const code = generateShortCode(7);
      expect(code).toHaveLength(7);
    });

    it('should generate unique codes', () => {
      const codes = new Set();
      for (let i = 0; i < 100; i++) {
        codes.add(generateShortCode(7));
      }
      // Should have generated mostly unique codes
      expect(codes.size).toBeGreaterThan(95);
    });

    it('should only contain base62 characters', () => {
      const code = generateShortCode(10);
      expect(code).toMatch(/^[0-9A-Za-z]+$/);
    });
  });

  describe('encodeBase62', () => {
    it('should encode 0 correctly', () => {
      expect(encodeBase62(0)).toBe('0');
    });

    it('should encode positive numbers', () => {
      expect(encodeBase62(62)).toBe('10');
      expect(encodeBase62(100)).toBe('1c');
      expect(encodeBase62(1000)).toBe('G8');
    });

    it('should handle large numbers', () => {
      const encoded = encodeBase62(123456789);
      expect(encoded).toBeTruthy();
      expect(encoded.length).toBeGreaterThan(0);
    });
  });

  describe('decodeBase62', () => {
    it('should decode single characters', () => {
      expect(decodeBase62('0')).toBe(0);
      expect(decodeBase62('9')).toBe(9);
      expect(decodeBase62('A')).toBe(10);
      expect(decodeBase62('z')).toBe(61);
    });

    it('should decode multi-character strings', () => {
      expect(decodeBase62('10')).toBe(62);
      expect(decodeBase62('1c')).toBe(100);
    });

    it('should be inverse of encode', () => {
      const numbers = [0, 1, 62, 100, 1000, 123456];
      numbers.forEach((num) => {
        const encoded = encodeBase62(num);
        const decoded = decodeBase62(encoded);
        expect(decoded).toBe(num);
      });
    });

    it('should throw on invalid characters', () => {
      expect(() => decodeBase62('!')).toThrow();
      expect(() => decodeBase62('@')).toThrow();
    });

    it('roundtrips some values', () => {
      const nums = [0, 1, 61, 62, 63, 100, 1000, 123456, 987654321];
      for (const n of nums) expect(decodeBase62(encodeBase62(n))).toBe(n);
    });
  });

  describe('generateIdempotencyHash', () => {
    it('should generate consistent hashes for same URL', () => {
      const url = 'https://example.com/test';
      const hash1 = generateIdempotencyHash(url);
      const hash2 = generateIdempotencyHash(url);
      expect(hash1).toBe(hash2);
    });

    it('should generate different hashes for different URLs', () => {
      const hash1 = generateIdempotencyHash('https://example.com/1');
      const hash2 = generateIdempotencyHash('https://example.com/2');
      expect(hash1).not.toBe(hash2);
    });

    it('should generate base62 strings', () => {
      const hash = generateIdempotencyHash('https://example.com');
      expect(hash).toMatch(/^[0-9A-Za-z]+$/);
    });
  });

  describe('isValidShortCode', () => {
    it('should accept valid short codes', () => {
      expect(isValidShortCode('abc')).toBe(true);
      expect(isValidShortCode('ABC123')).toBe(true);
      expect(isValidShortCode('abc123XYZ')).toBe(true);
    });

    it('should reject too short codes', () => {
      expect(isValidShortCode('ab')).toBe(false);
      expect(isValidShortCode('a')).toBe(false);
      expect(isValidShortCode('')).toBe(false);
    });

    it('should reject too long codes', () => {
      expect(isValidShortCode('a'.repeat(21))).toBe(false);
    });

    it('should reject invalid characters', () => {
      expect(isValidShortCode('abc-123')).toBe(false);
      expect(isValidShortCode('abc_123')).toBe(false);
      expect(isValidShortCode('abc!123')).toBe(false);
    });
  });
});

