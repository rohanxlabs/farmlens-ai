import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import type { PoolClient } from 'pg'
import { pool } from '../db/pool'

// ── Secret helpers ────────────────────────────────────────────────────────────

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable is required in production')
    }
    console.warn('⚠️  JWT_SECRET not set — using insecure dev fallback. Set JWT_SECRET in .env')
    return 'dev-secret-insecure-do-not-use-in-production'
  }
  return secret
}

function getRefreshSecret(): string {
  const secret = process.env.REFRESH_TOKEN_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('REFRESH_TOKEN_SECRET environment variable is required in production')
    }
    console.warn('⚠️  REFRESH_TOKEN_SECRET not set — using insecure dev fallback. Set REFRESH_TOKEN_SECRET in .env')
    return 'dev-refresh-secret-insecure-do-not-use-in-production'
  }
  return secret
}

const JWT_SECRET      = getJwtSecret()
// Reserved for future JWT-signed refresh tokens; currently refresh tokens are
// opaque hashes stored in the DB (no JWT signing needed).
const _REFRESH_SECRET = getRefreshSecret()

/** Short-lived access token: 15 minutes */
const ACCESS_EXPIRES_IN = '15m'
const REFRESH_TTL_MS    = 30 * 24 * 60 * 60 * 1000

export interface SessionPayload {
  id: string
  email: string
}

// ── Access token ──────────────────────────────────────────────────────────────

export function createSessionToken(user: SessionPayload): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: ACCESS_EXPIRES_IN })
}

export function verifySessionToken(token: string): SessionPayload {
  return jwt.verify(token, JWT_SECRET) as SessionPayload
}

// ── Refresh token ─────────────────────────────────────────────────────────────

/**
 * Creates a new opaque refresh token, stores a SHA-256 hash in the DB,
 * and returns the raw token to be placed in an httpOnly cookie.
 */
/**
 * Inserts a new refresh token row. Accepts an optional existing client so the
 * caller can run this inside a transaction (used by rotateRefreshToken).
 */
async function insertRefreshToken(
  userId: string,
  client: PoolClient | typeof pool = pool
): Promise<string> {
  const rawToken  = crypto.randomBytes(40).toString('hex')
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)

  await client.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  )

  return rawToken
}

export async function createRefreshToken(userId: string): Promise<string> {
  return insertRefreshToken(userId)
}

/**
 * Validates and rotates a refresh token atomically.
 *
 * The DELETE and INSERT are wrapped in a single transaction so a concurrent
 * request racing on the same token can never observe the window where the old
 * token is gone but no new one exists yet.
 *
 * Returns the user_id on success. Throws if the token is invalid/expired.
 */
export async function rotateRefreshToken(rawToken: string): Promise<{ userId: string; newRawToken: string }> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const { rows } = await client.query(
      `DELETE FROM refresh_tokens
       WHERE token_hash = $1 AND expires_at > NOW()
       RETURNING user_id`,
      [tokenHash]
    )

    if (!rows[0]) {
      await client.query('ROLLBACK')
      throw new Error('Invalid or expired refresh token')
    }

    const userId = rows[0].user_id as string
    const newRawToken = await insertRefreshToken(userId, client)

    await client.query('COMMIT')
    return { userId, newRawToken }
  } catch (err) {
    // Only rollback if we haven't already (the invalid-token path above already rolled back)
    try { await client.query('ROLLBACK') } catch { /* ignore */ }
    throw err
  } finally {
    client.release()
  }
}

/** Invalidates all refresh tokens for a user (logout). */
export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await pool.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId])
}
