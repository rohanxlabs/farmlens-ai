/**
 * loginThrottle unit tests.
 *
 * The module uses a module-level Map, so we isolate each test suite
 * with a unique email address to avoid cross-test bleed.
 */
import { isLockedOut, lockoutRemainingMs, recordFailure, resetFailures } from '../services/loginThrottle'

// Generate a unique email per test to keep the in-memory store clean
let counter = 0
const freshEmail = () => `throttle-test-${++counter}-${Date.now()}@test.com`

describe('loginThrottle', () => {
  describe('before any failures', () => {
    it('isLockedOut returns false', () => {
      expect(isLockedOut(freshEmail())).toBe(false)
    })

    it('lockoutRemainingMs returns 0', () => {
      expect(lockoutRemainingMs(freshEmail())).toBe(0)
    })
  })

  describe('recording failures', () => {
    it('does not lock out after 1 failure', () => {
      const email = freshEmail()
      recordFailure(email)
      expect(isLockedOut(email)).toBe(false)
    })

    it('does not lock out after 4 failures', () => {
      const email = freshEmail()
      for (let i = 0; i < 4; i++) recordFailure(email)
      expect(isLockedOut(email)).toBe(false)
    })

    it('locks out after 5 failures', () => {
      const email = freshEmail()
      for (let i = 0; i < 5; i++) recordFailure(email)
      expect(isLockedOut(email)).toBe(true)
    })

    it('lockoutRemainingMs is positive when locked', () => {
      const email = freshEmail()
      for (let i = 0; i < 5; i++) recordFailure(email)
      expect(lockoutRemainingMs(email)).toBeGreaterThan(0)
    })

    it('lockoutRemainingMs is ~15 minutes when freshly locked', () => {
      const email = freshEmail()
      for (let i = 0; i < 5; i++) recordFailure(email)
      const remaining = lockoutRemainingMs(email)
      // Allow 2 seconds of test execution slack
      expect(remaining).toBeLessThanOrEqual(15 * 60 * 1000)
      expect(remaining).toBeGreaterThan(15 * 60 * 1000 - 2000)
    })
  })

  describe('resetting failures', () => {
    it('clears the counter so isLockedOut returns false', () => {
      const email = freshEmail()
      for (let i = 0; i < 5; i++) recordFailure(email)
      expect(isLockedOut(email)).toBe(true)

      resetFailures(email)
      expect(isLockedOut(email)).toBe(false)
    })

    it('clears the counter so further failures start fresh', () => {
      const email = freshEmail()
      for (let i = 0; i < 5; i++) recordFailure(email)
      resetFailures(email)
      // Only 1 failure after reset — should not be locked
      recordFailure(email)
      expect(isLockedOut(email)).toBe(false)
    })
  })
})
