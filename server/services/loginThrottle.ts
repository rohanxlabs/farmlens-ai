/**
 * DB-backed per-email login throttle.
 *
 * After MAX_FAILURES consecutive wrong-password attempts the account is locked
 * for LOCKOUT_MS milliseconds. The counter is stored in the `login_attempts`
 * table so it survives server restarts and works across multiple processes.
 *
 * The table is created on first use (via db.ts initDB), not here, so this
 * module stays free of startup side-effects.
 */

import { pool } from '../db/pool'

const MAX_FAILURES = 5
const LOCKOUT_MS   = 15 * 60 * 1000   // 15 minutes

/** Returns true when the email is currently locked out. */
export async function isLockedOut(email: string): Promise<boolean> {
  const { rows } = await pool.query<{ locked_until: Date | null }>(
    `SELECT locked_until FROM login_attempts WHERE email = $1`,
    [email.toLowerCase()]
  )
  if (!rows[0]?.locked_until) return false
  if (new Date() >= rows[0].locked_until) {
    // Lock has expired — clear it so the next login starts fresh
    await pool.query(
      `DELETE FROM login_attempts WHERE email = $1`,
      [email.toLowerCase()]
    )
    return false
  }
  return true
}

/** How many milliseconds remain in the lockout (0 if not locked). */
export async function lockoutRemainingMs(email: string): Promise<number> {
  const { rows } = await pool.query<{ locked_until: Date | null }>(
    `SELECT locked_until FROM login_attempts WHERE email = $1`,
    [email.toLowerCase()]
  )
  if (!rows[0]?.locked_until) return 0
  const remaining = rows[0].locked_until.getTime() - Date.now()
  return remaining > 0 ? remaining : 0
}

/** Call on every failed password attempt. Applies lockout after MAX_FAILURES. */
export async function recordFailure(email: string): Promise<void> {
  // Upsert: increment failure count. If we hit the threshold, set locked_until.
  await pool.query(
    `INSERT INTO login_attempts (email, failures, locked_until)
     VALUES ($1, 1, NULL)
     ON CONFLICT (email) DO UPDATE
       SET failures    = login_attempts.failures + 1,
           locked_until = CASE
             WHEN login_attempts.failures + 1 >= $2
             THEN NOW() + ($3 * INTERVAL '1 millisecond')
             ELSE NULL
           END`,
    [email.toLowerCase(), MAX_FAILURES, LOCKOUT_MS]
  )
}

/** Call on successful login to clear the counter. */
export async function resetFailures(email: string): Promise<void> {
  await pool.query(
    `DELETE FROM login_attempts WHERE email = $1`,
    [email.toLowerCase()]
  )
}
