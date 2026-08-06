import jwt from 'jsonwebtoken'
import crypto from 'crypto'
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
export async function createRefreshToken(userId: string): Promise<string> {
  const rawToken  = crypto.randomBytes(40).toString('hex')
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)

  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  )

  return rawToken
}

/**
 * Validates and rotates a refresh token.
 * Returns the user_id on success. Throws if the token is invalid/expired.
 * Old token is deleted and a new one is issued (rotation).
 */
export async function rotateRefreshToken(rawToken: string): Promise<{ userId: string; newRawToken: string }> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')

  const { rows } = await pool.query(
    `DELETE FROM refresh_tokens
     WHERE token_hash = $1 AND expires_at > NOW()
     RETURNING user_id`,
    [tokenHash]
  )

  if (!rows[0]) {
    throw new Error('Invalid or expired refresh token')
  }

  const userId = rows[0].user_id as string
  const newRawToken = await createRefreshToken(userId)
  return { userId, newRawToken }
}

/** Invalidates all refresh tokens for a user (logout). */
export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await pool.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId])
}
