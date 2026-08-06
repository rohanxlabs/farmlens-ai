import { pool } from '../db/pool'
import type { Insight } from './insightEngine'

export async function saveInsights(userId: string, insights: Insight[]): Promise<void> {
  if (insights.length === 0) return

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
      ins.signals,      // TEXT[] — pg driver serialises JS arrays directly
      ins.confidence
    )
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`
  })

  await pool.query(
    `INSERT INTO insights (user_id, field_id, type, message, why_text, signals, confidence)
     VALUES ${placeholders.join(', ')}`,
    values
  )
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
