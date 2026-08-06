/**
 * Shared input validation helpers used across route handlers.
 * Keeping them here avoids duplicating regex/constants in multiple files.
 */

// RFC 5322-inspired email regex — rejects obvious non-emails without requiring a library.
// Covers user@domain.tld, user+tag@sub.domain.tld, etc.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && EMAIL_RE.test(email.trim())
}

/** Field and crop names: non-empty, max 100 chars, no leading/trailing whitespace tricks */
export const FIELD_NAME_MAX = 100
export const CROP_NAME_MAX  = 100

/** Allowed values for the `units` preference */
export const ALLOWED_UNITS = ['metric', 'imperial'] as const
export type  Units = typeof ALLOWED_UNITS[number]

/** Allowed BCP-47 language codes accepted by the settings endpoint */
export const ALLOWED_LANGUAGES = ['en', 'hi', 'te', 'ta', 'pa', 'mr', 'bn', 'gu', 'kn', 'ml'] as const
export type  Language = typeof ALLOWED_LANGUAGES[number]
