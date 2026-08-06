import { describe, it, expect } from 'vitest'
import { formatDate, severityToPillVariant } from '../lib/scanUtils'

describe('formatDate', () => {
  it('formats an ISO date string into a localised date', () => {
    // Use a fixed UTC date so the test is timezone-independent
    const result = formatDate('2025-06-15T00:00:00.000Z')
    // Should contain the year and some representation of the month/day
    expect(result).toMatch(/2025/)
  })

  it('returns a non-empty string for a valid ISO string', () => {
    const result = formatDate('2024-01-01T12:00:00Z')
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
  })
})

describe('severityToPillVariant', () => {
  it('returns "high" for High severity', () => {
    expect(severityToPillVariant('High')).toBe('high')
  })

  it('returns "medium" for Medium severity', () => {
    expect(severityToPillVariant('Medium')).toBe('medium')
  })

  it('returns "low" for Low severity', () => {
    expect(severityToPillVariant('Low')).toBe('low')
  })

  it('returns "low" for any unrecognised severity string', () => {
    expect(severityToPillVariant('Critical')).toBe('low')
    expect(severityToPillVariant('')).toBe('low')
    expect(severityToPillVariant('None')).toBe('low')
  })

  it('is case-sensitive — lowercase "high" falls through to "low"', () => {
    expect(severityToPillVariant('high')).toBe('low')
    expect(severityToPillVariant('medium')).toBe('low')
  })
})
