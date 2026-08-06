/**
 * Short-lived one-time tokens for email verification and password reset.
 *
 * Tokens are stored in the `auth_tokens` DB table with a type discriminator,
 * the hashed token value (SHA-256), and an expiry timestamp.
 *
 * Using hashed storage means a DB leak doesn't expose usable tokens.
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
 */
export async function createAuthToken(
  userId: string,
  type: AuthTokenType
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hash(rawToken)
  const expiresAt = new Date(Date.now() + TTL[type])

  // Replace any existing token of the same type for this user
  await pool.query(
    `DELETE FROM auth_tokens WHERE user_id = $1 AND type = $2`,
    [userId, type]
  )

  await pool.query(
    `INSERT INTO auth_tokens (user_id, type, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, type, tokenHash, expiresAt]
  )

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
