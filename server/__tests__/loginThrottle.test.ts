/**
 * loginThrottle unit tests.
 *
 * The throttle is now DB-backed, so we mock the pg pool and verify the
 * correct queries are issued for each operation.
 */

// ── Mock the pg pool before importing the module under test ──────────────────
jest.mock('../db/pool', () => ({
  pool: { query: jest.fn() }
}))

import { pool } from '../db/pool'
import { isLockedOut, lockoutRemainingMs, recordFailure, resetFailures } from '../services/loginThrottle'

const mockQuery = pool.query as jest.Mock

beforeEach(() => mockQuery.mockReset())

// ── isLockedOut ───────────────────────────────────────────────────────────────

describe('isLockedOut', () => {
  it('returns false when no row exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    expect(await isLockedOut('user@test.com')).toBe(false)
  })

  it('returns false when locked_until is null', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: null }] })
    expect(await isLockedOut('user@test.com')).toBe(false)
  })

  it('returns false and deletes row when lock has expired', async () => {
    const expired = new Date(Date.now() - 1000) // 1 second in the past
    mockQuery
      .mockResolvedValueOnce({ rows: [{ locked_until: expired }] }) // SELECT
      .mockResolvedValueOnce({ rows: [] })                          // DELETE
    expect(await isLockedOut('user@test.com')).toBe(false)
    // The DELETE query should have been issued
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('returns true when locked_until is in the future', async () => {
    const future = new Date(Date.now() + 15 * 60 * 1000)
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: future }] })
    expect(await isLockedOut('user@test.com')).toBe(true)
  })
})

// ── lockoutRemainingMs ────────────────────────────────────────────────────────

describe('lockoutRemainingMs', () => {
  it('returns 0 when no row exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    expect(await lockoutRemainingMs('user@test.com')).toBe(0)
  })

  it('returns 0 when locked_until is null', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: null }] })
    expect(await lockoutRemainingMs('user@test.com')).toBe(0)
  })

  it('returns a positive number when locked_until is in the future', async () => {
    const future = new Date(Date.now() + 10 * 60 * 1000)
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: future }] })
    const remaining = await lockoutRemainingMs('user@test.com')
    expect(remaining).toBeGreaterThan(0)
    expect(remaining).toBeLessThanOrEqual(10 * 60 * 1000)
  })
})

// ── recordFailure ─────────────────────────────────────────────────────────────

describe('recordFailure', () => {
  it('issues an upsert query with the correct email', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    await recordFailure('Farmer@Test.com')
    expect(mockQuery).toHaveBeenCalledTimes(1)
    // First parameter must be the lower-cased email
    expect(mockQuery.mock.calls[0][1][0]).toBe('farmer@test.com')
  })
})

// ── resetFailures ─────────────────────────────────────────────────────────────

describe('resetFailures', () => {
  it('issues a DELETE query with the correct email', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    await resetFailures('Farmer@Test.com')
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(mockQuery.mock.calls[0][1][0]).toBe('farmer@test.com')
  })
})
