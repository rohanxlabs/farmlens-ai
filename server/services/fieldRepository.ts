import { pool } from '../db/pool'

export async function createField(
  userId: string,
  data: { name: string; crop: string; acreage?: number | null }
) {
  // health_score starts NULL — it will be computed from real scan data
  // the first time refreshHealthScore() is called for this field.
  const { rows } = await pool.query(
    `INSERT INTO fields (user_id, name, crop, acreage, health_score)
     VALUES ($1, $2, $3, $4, NULL)
     RETURNING *`,
    [userId, data.name, data.crop, data.acreage ?? null]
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
 * Recomputes the field's health_score from its real scan data.
 *
 * Formula (scan-based, no randomness):
 *   - Collect all scans for this field.
 *   - Healthy scans contribute their confidence score directly.
 *   - Unhealthy scans subtract (confidence × 0.6) — severe disease weighs more.
 *   - Result clamped 0–100 and rounded.
 *   - Returns null when the field has no scans yet.
 *
 * previous_health_score is stored before updating so the insight engine
 * can detect drops between refreshes.
 */
export async function refreshHealthScore(userId: string, fieldId: string) {
  const field = await getField(userId, fieldId)
  if (!field) return null

  // Query all scans for this field (no limit — we want the full picture)
  const { rows: scans } = await pool.query(
    `SELECT disease, confidence FROM scans
     WHERE user_id = $1 AND field_id = $2
     ORDER BY created_at DESC`,
    [userId, fieldId]
  )

  let next: number | null = null

  if (scans.length > 0) {
    let score = 0
    for (const scan of scans) {
      const conf = Number(scan.confidence)
      if (scan.disease === 'Healthy') {
        score += conf
      } else {
        score -= conf * 0.6
      }
    }
    // Normalise by scan count and clamp to 0–100
    next = Math.round(Math.min(100, Math.max(0, score / scans.length)))
  }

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
