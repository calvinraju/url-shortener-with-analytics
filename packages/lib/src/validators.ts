/**
 * URL validation and sanitization
 */

const ALLOWED_PROTOCOLS = ['http:', 'https:'];
const MAX_URL_LENGTH = 2048;

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validate and sanitize a URL
 */
export function validateUrl(url: string): ValidationResult {
  if (!url || typeof url !== 'string') {
    return { valid: false, error: 'URL is required and must be a string' };
  }

  if (url.length > MAX_URL_LENGTH) {
    return { valid: false, error: `URL exceeds maximum length of ${MAX_URL_LENGTH} characters` };
  }

  // Try to parse the URL
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (e) {
    return { valid: false, error: 'Invalid URL format' };
  }

  // Check protocol
  if (!ALLOWED_PROTOCOLS.includes(parsed.protocol)) {
    return {
      valid: false,
      error: `Protocol must be one of: ${ALLOWED_PROTOCOLS.join(', ')}`,
    };
  }

  // Check for localhost/private IPs (basic check)
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.startsWith('127.') ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('172.16.')
  ) {
    return { valid: false, error: 'Private/localhost URLs are not allowed' };
  }

  return { valid: true };
}

/**
 * Validate custom alias
 */
export function validateCustomAlias(alias: string): ValidationResult {
  if (!alias || typeof alias !== 'string') {
    return { valid: false, error: 'Alias must be a non-empty string' };
  }

  if (alias.length < 3) {
    return { valid: false, error: 'Alias must be at least 3 characters' };
  }

  if (alias.length > 20) {
    return { valid: false, error: 'Alias must not exceed 20 characters' };
  }

  // Only allow alphanumeric, dash, and underscore
  if (!/^[a-zA-Z0-9_-]+$/.test(alias)) {
    return {
      valid: false,
      error: 'Alias can only contain alphanumeric characters, dashes, and underscores',
    };
  }

  // Reserved words
  const reserved = ['api', 'admin', 'links', 'analytics', 'health', 'status'];
  if (reserved.includes(alias.toLowerCase())) {
    return { valid: false, error: 'This alias is reserved' };
  }

  return { valid: true };
}

/**
 * Validate date format YYYY-MM-DD
 */
export function validateDateFormat(date: string): ValidationResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { valid: false, error: 'Date must be in YYYY-MM-DD format' };
  }

  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) {
    return { valid: false, error: 'Invalid date' };
  }

  return { valid: true };
}

/**
 * Validate date range
 */
export function validateDateRange(from: string, to: string): ValidationResult {
  const fromValidation = validateDateFormat(from);
  if (!fromValidation.valid) {
    return { valid: false, error: `Invalid 'from' date: ${fromValidation.error}` };
  }

  const toValidation = validateDateFormat(to);
  if (!toValidation.valid) {
    return { valid: false, error: `Invalid 'to' date: ${toValidation.error}` };
  }

  const fromDate = new Date(from);
  const toDate = new Date(to);

  if (fromDate > toDate) {
    return { valid: false, error: "'from' date must be before or equal to 'to' date" };
  }

  // Max 90 days range
  const diffDays = (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays > 90) {
    return { valid: false, error: 'Date range cannot exceed 90 days' };
  }

  return { valid: true };
}

export function isValidAlias(alias: string): boolean {
  if (alias.length < 3 || alias.length > 32) return false;
  // Must start and end with alphanumeric, middle can have dashes
  if (!/^[A-Za-z0-9]/.test(alias)) return false; // Must start with alphanumeric
  if (!/[A-Za-z0-9]$/.test(alias)) return false; // Must end with alphanumeric
  return /^[A-Za-z0-9-]+$/.test(alias); // Only alphanumeric and dashes allowed
}
