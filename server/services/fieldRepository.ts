import { pool } from '../db/pool'

export async function createField(
  userId: string,
  data: { name: string; crop: string; acreage?: number | null }
) {
  // health_score is set explicitly here (not as a DB DEFAULT) so we control
  // the value and it's visible in application logic. Random 70-95 simulates
  // an initial satellite health reading at field creation time.
  const initialHealth = Math.floor(Math.random() * 26) + 70 // 70..95

  const { rows } = await pool.query(
    `INSERT INTO fields (user_id, name, crop, acreage, health_score)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [userId, data.name, data.crop, data.acreage ?? null, initialHealth]
  )
  return rows[0]
}

export async function getFields(userId: string) {
  const { rows } = await pool.query(
    `SELECT * FROM fields
     WHERE user_id = $1
     ORDER BY created_at ASC`,
    [userId]
  )
  return rows
}

export async function getField(userId: string, fieldId: string) {
  const { rows } = await pool.query(
    `SELECT * FROM fields
     WHERE id = $1 AND user_id = $2`,
    [fieldId, userId]
  )
  return rows[0] ?? null
}

/**
 * Simulates a satellite health-score refresh.
 * Nudges health_score by a small random delta (±1–4), clamped 40–100.
 * Stores the previous value in previous_health_score for the insight engine
 * to detect drops.
 *
 * PLACEHOLDER — this is not real satellite/NDVI data. Replace with a real
 * satellite integration (e.g. Sentinel Hub) in a future tier.
 */
export async function refreshHealthScore(userId: string, fieldId: string) {
  // Fetch current score first (ownership-checked)
  const field = await getField(userId, fieldId)
  if (!field) return null

  const current = Number(field.health_score ?? 80)
  const delta = (Math.random() < 0.5 ? 1 : -1) * (Math.floor(Math.random() * 4) + 1)
  const next = Math.min(100, Math.max(40, current + delta))

  const { rows } = await pool.query(
    `UPDATE fields
     SET previous_health_score = health_score,
         health_score = $1
     WHERE id = $2 AND user_id = $3
     RETURNING *`,
    [next, fieldId, userId]
  )
  return rows[0] ?? null
}

export async function deleteField(userId: string, fieldId: string) {
  const { rows } = await pool.query(
    `DELETE FROM fields
     WHERE id = $1 AND user_id = $2
     RETURNING *`,
    [fieldId, userId]
  )
  return rows[0] ?? null
}
