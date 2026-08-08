import { pool } from './db/pool'
import { runMigrations } from './db/migrate'

/**
 * initDB — public startup entry point.
 *
 * Delegates to the migration runner in server/db/migrate.ts.
 * Keeping this function so callers in server/index.ts don't need updating.
 */
export async function initDB() {
  await runMigrations()
}

export async function saveScan(
  userId: string,
  result: {
    disease: string
    confidence: number
    severity: string
    affectedArea: string
    treatment: {
      pesticide: string
      dosage: string
      schedule: string
    }
    description: string
  },
  fieldId?: string
) {
  const { rows } = await pool.query(
    `INSERT INTO scans (
      user_id, disease, confidence, severity, affected_area,
      pesticide, dosage, schedule, description, field_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING *`,
    [
      userId,
      result.disease,
      result.confidence,
      result.severity,
      result.affectedArea,
      result.treatment.pesticide,
      result.treatment.dosage,
      result.treatment.schedule,
      result.description,
      fieldId ?? null
    ]
  )
  return rows[0]
}

export async function getScans(
  userId: string,
  { fieldId, limit }: { fieldId?: string; limit?: number } = {}
) {
  const effectiveLimit = limit ?? 10
  if (fieldId) {
    const { rows } = await pool.query(
      `SELECT * FROM scans
       WHERE user_id = $1 AND field_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [userId, fieldId, effectiveLimit]
    )
    return rows
  }
  const { rows } = await pool.query(
    `SELECT * FROM scans
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, effectiveLimit]
  )
  return rows
}
