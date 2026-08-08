/**
 * Short-lived one-time tokens for email verification and password reset.
 *
 * Tokens are stored in the `auth_tokens` DB table with a type discriminator,
 * the hashed token value (SHA-256), and an expiry timestamp.
 *
 * Using hashed storage means a DB leak doesn't expose usable tokens.
 * The delete+insert is wrapped in a transaction so a crash between the two
 * steps never leaves the user with no usable token.
 */

import crypto from 'crypto'
import { pool } from '../db/pool'

export type AuthTokenType = 'email_verification' | 'password_reset'

const TTL: Record<AuthTokenType, number> = {
  email_verification: 24 * 60 * 60 * 1000,  // 24 hours
  password_reset:      1 * 60 * 60 * 1000,  //  1 hour
}

function hash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/**
 * Creates a new one-time token, persists it, and returns the raw value.
 * Any previous tokens of the same type for this user are replaced.
 * Wrapped in a transaction so the delete+insert is atomic.
 */
export async function createAuthToken(
  userId: string,
  type: AuthTokenType
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hash(rawToken)
  const expiresAt = new Date(Date.now() + TTL[type])

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Replace any existing token of the same type for this user
    await client.query(
      `DELETE FROM auth_tokens WHERE user_id = $1 AND type = $2`,
      [userId, type]
    )
    await client.query(
      `INSERT INTO auth_tokens (user_id, type, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, type, tokenHash, expiresAt]
    )
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return rawToken
}

/**
 * Validates a raw token. Returns the user_id if valid, null otherwise.
 * The token row is deleted on first use (one-time).
 */
export async function consumeAuthToken(
  rawToken: string,
  type: AuthTokenType
): Promise<string | null> {
  const tokenHash = hash(rawToken)

  const { rows } = await pool.query(
    `DELETE FROM auth_tokens
     WHERE token_hash = $1 AND type = $2 AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash, type]
  )

  return rows[0]?.user_id ?? null
}
