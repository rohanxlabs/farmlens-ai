/**
 * In-memory per-email login throttle.
 *
 * After MAX_FAILURES consecutive wrong-password attempts for an email address
 * the account is locked for LOCKOUT_MS milliseconds. The counter resets on a
 * successful login or when the lockout window expires.
 *
 * This is intentionally in-memory (no DB round-trip on every login attempt).
 * Limitation: resets on server restart and does not span multiple processes.
 * For multi-instance deployments, replace the Map with a Redis-backed counter.
 */

const MAX_FAILURES = 5
const LOCKOUT_MS   = 15 * 60 * 1000   // 15 minutes

interface AttemptRecord {
  failures: number
  lockedUntil: number | null  // epoch ms, null = not locked
}

const store = new Map<string, AttemptRecord>()

function getRecord(email: string): AttemptRecord {
  return store.get(email) ?? { failures: 0, lockedUntil: null }
}

/** Returns true when the email is currently locked out. */
export function isLockedOut(email: string): boolean {
  const rec = getRecord(email)
  if (!rec.lockedUntil) return false
  if (Date.now() >= rec.lockedUntil) {
    // Lock has expired — clear it
    store.delete(email)
    return false
  }
  return true
}

/** How many milliseconds remain in the lockout (0 if not locked). */
export function lockoutRemainingMs(email: string): number {
  const rec = getRecord(email)
  if (!rec.lockedUntil) return 0
  const remaining = rec.lockedUntil - Date.now()
  return remaining > 0 ? remaining : 0
}

/** Call on every failed password attempt. Applies lockout after MAX_FAILURES. */
export function recordFailure(email: string): void {
  const rec = getRecord(email)
  const failures = rec.failures + 1
  if (failures >= MAX_FAILURES) {
    store.set(email, { failures, lockedUntil: Date.now() + LOCKOUT_MS })
  } else {
    store.set(email, { failures, lockedUntil: null })
  }
}

/** Call on successful login to clear the counter. */
export function resetFailures(email: string): void {
  store.delete(email)
}
