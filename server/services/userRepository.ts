import { pool } from '../db/pool'

export interface DbUser {
  id: string
  email: string
  password_hash: string
  created_at: string
  email_verified: boolean
}

export async function findUserByEmail(email: string): Promise<DbUser | null> {
  const result = await pool.query(
    'SELECT * FROM users WHERE email = $1',
    [email.toLowerCase()]
  )
  return result.rows[0] || null
}

export async function findUserById(id: string): Promise<DbUser | null> {
  const result = await pool.query(
    'SELECT * FROM users WHERE id = $1',
    [id]
  )
  return result.rows[0] || null
}

export async function createUser(email: string, passwordHash: string): Promise<DbUser> {
  const result = await pool.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING *',
    [email.toLowerCase(), passwordHash]
  )
  return result.rows[0]
}

/** Marks the user's email as verified. */
export async function markEmailVerified(userId: string): Promise<void> {
  await pool.query(
    'UPDATE users SET email_verified = TRUE WHERE id = $1',
    [userId]
  )
}

/** Replaces the user's password hash. */
export async function updateUserPassword(userId: string, newPasswordHash: string): Promise<void> {
  await pool.query(
    'UPDATE users SET password_hash = $1 WHERE id = $2',
    [newPasswordHash, userId]
  )
}
