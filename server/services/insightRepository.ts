import { pool } from '../db/pool'
import type { Insight } from './insightEngine'

/**
 * Replaces a user's insights atomically:
 *   1. Delete all existing insights for the user (prevents unbounded accumulation).
 *   2. Bulk-insert the freshly generated set.
 * Both steps run inside a transaction so repeated calls to POST /insights/generate
 * never create duplicate rows.
 */
export async function saveInsights(userId: string, insights: Insight[]): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Clear stale insights for this user before writing the new batch
    await client.query(`DELETE FROM insights WHERE user_id = $1`, [userId])

    if (insights.length > 0) {
      // Bulk insert — one row per insight, all timestamped NOW()
      const values: unknown[] = []
      const placeholders = insights.map((ins, i) => {
        const base = i * 7
        values.push(
          userId,
          ins.fieldId ?? null,
          ins.type,
          ins.message,
          ins.whyText,
          ins.signals,    // TEXT[] — pg driver serialises JS arrays directly
          ins.confidence
        )
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`
      })

      await client.query(
        `INSERT INTO insights (user_id, field_id, type, message, why_text, signals, confidence)
         VALUES ${placeholders.join(', ')}`,
        values
      )
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function getInsights(
  userId: string,
  { fieldId, limit }: { fieldId?: string; limit?: number } = {}
) {
  const effectiveLimit = limit ?? 50
  if (fieldId) {
    const { rows } = await pool.query(
      `SELECT * FROM insights
       WHERE user_id = $1 AND field_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [userId, fieldId, effectiveLimit]
    )
    return rows
  }
  const { rows } = await pool.query(
    `SELECT * FROM insights
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, effectiveLimit]
  )
  return rows
}
