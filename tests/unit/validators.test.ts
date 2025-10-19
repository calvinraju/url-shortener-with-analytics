import { describe, it, expect } from 'vitest';
import {
  validateUrl,
  validateCustomAlias,
  validateDateFormat,
  validateDateRange,
  isValidAlias,
} from '@urlsa/lib';

describe('validators', () => {
  describe('validateUrl', () => {
    it('should accept valid HTTP URLs', () => {
      const result = validateUrl('http://example.com');
      expect(result.valid).toBe(true);
    });

    it('should accept valid HTTPS URLs', () => {
      const result = validateUrl('https://example.com/path?query=1');
      expect(result.valid).toBe(true);
    });

    it('should reject empty URLs', () => {
      const result = validateUrl('');
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject invalid URLs', () => {
      const result = validateUrl('not-a-url');
      expect(result.valid).toBe(false);
    });

    it('should reject non-HTTP(S) protocols', () => {
      const result = validateUrl('ftp://example.com');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Protocol');
    });

    it('should reject localhost URLs', () => {
      const result = validateUrl('http://localhost:3000');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Private');
    });

    it('should reject private IP addresses', () => {
      expect(validateUrl('http://127.0.0.1').valid).toBe(false);
      expect(validateUrl('http://10.0.0.1').valid).toBe(false);
      expect(validateUrl('http://192.168.1.1').valid).toBe(false);
    });

    it('should reject URLs that are too long', () => {
      const longUrl = 'https://example.com/' + 'a'.repeat(3000);
      const result = validateUrl(longUrl);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('maximum length');
    });
  });

  describe('validateCustomAlias', () => {
    it('should accept valid aliases', () => {
      expect(validateCustomAlias('mylink').valid).toBe(true);
      expect(validateCustomAlias('my-link').valid).toBe(true);
      expect(validateCustomAlias('my_link').valid).toBe(true);
      expect(validateCustomAlias('MyLink123').valid).toBe(true);
    });

    it('should reject too short aliases', () => {
      const result = validateCustomAlias('ab');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('at least 3');
    });

    it('should reject too long aliases', () => {
      const result = validateCustomAlias('a'.repeat(21));
      expect(result.valid).toBe(false);
      expect(result.error).toContain('not exceed 20');
    });

    it('should reject invalid characters', () => {
      expect(validateCustomAlias('my link').valid).toBe(false);
      expect(validateCustomAlias('my@link').valid).toBe(false);
      expect(validateCustomAlias('my.link').valid).toBe(false);
    });

    it('should reject reserved words', () => {
      expect(validateCustomAlias('api').valid).toBe(false);
      expect(validateCustomAlias('admin').valid).toBe(false);
      expect(validateCustomAlias('links').valid).toBe(false);
      expect(validateCustomAlias('API').valid).toBe(false); // case insensitive
    });
  });

  describe('validateDateFormat', () => {
    it('should accept valid dates', () => {
      expect(validateDateFormat('2024-01-01').valid).toBe(true);
      expect(validateDateFormat('2024-12-31').valid).toBe(true);
    });

    it('should reject invalid formats', () => {
      expect(validateDateFormat('01-01-2024').valid).toBe(false);
      expect(validateDateFormat('2024/01/01').valid).toBe(false);
      expect(validateDateFormat('2024-1-1').valid).toBe(false);
    });

    it('should reject invalid dates', () => {
      expect(validateDateFormat('2024-13-01').valid).toBe(false);
      expect(validateDateFormat('2024-01-32').valid).toBe(false);
    });
  });

  describe('validateDateRange', () => {
    it('should accept valid date ranges', () => {
      const result = validateDateRange('2024-01-01', '2024-01-31');
      expect(result.valid).toBe(true);
    });

    it('should reject invalid from date', () => {
      const result = validateDateRange('2024-13-01', '2024-01-31');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('from');
    });

    it('should reject invalid to date', () => {
      const result = validateDateRange('2024-01-01', '2024-13-31');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('to');
    });

    it('should reject from > to', () => {
      const result = validateDateRange('2024-02-01', '2024-01-01');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('before');
    });

    it('should reject ranges > 90 days', () => {
      const result = validateDateRange('2024-01-01', '2024-05-01');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('90 days');
    });

    it('should accept same from and to dates', () => {
      const result = validateDateRange('2024-01-01', '2024-01-01');
    expect(result.valid).toBe(true);
  });
});

describe('isValidAlias', () => {
  it('should accept valid aliases', () => {
    expect(isValidAlias('abc')).toBe(true);
    expect(isValidAlias('test123')).toBe(true);
    expect(isValidAlias('my-alias')).toBe(true);
    expect(isValidAlias('ABC123')).toBe(true);
    expect(isValidAlias('a-b-c-123')).toBe(true);
    expect(isValidAlias('x'.repeat(32))).toBe(true); // Max length
  });

  it('should reject invalid aliases', () => {
    expect(isValidAlias('ab')).toBe(false); // Too short
    expect(isValidAlias('x'.repeat(33))).toBe(false); // Too long
    expect(isValidAlias('test@alias')).toBe(false); // Invalid characters
    expect(isValidAlias('test_alias')).toBe(false); // Underscores not allowed
    expect(isValidAlias('test.alias')).toBe(false); // Dots not allowed
    expect(isValidAlias('test alias')).toBe(false); // Spaces not allowed
    expect(isValidAlias('')).toBe(false); // Empty string
    expect(isValidAlias('-test')).toBe(false); // Leading dash
    expect(isValidAlias('test-')).toBe(false); // Trailing dash
  });

  it('should handle edge cases', () => {
    expect(isValidAlias('123')).toBe(true); // Numbers only
    expect(isValidAlias('ABC')).toBe(true); // Uppercase only
    expect(isValidAlias('abc')).toBe(true); // Lowercase only
  });
});
});



