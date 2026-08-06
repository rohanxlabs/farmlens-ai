import { pool } from '../db/pool'

export interface UserSettings {
  user_id: string
  disease_alerts: boolean
  weather_warnings: boolean
  irrigation_reminders: boolean
  units: 'metric' | 'imperial'
  language: string
}

/**
 * Returns settings for the user, creating a row with defaults if none exists.
 * Uses INSERT ... ON CONFLICT DO NOTHING so we never have a separate "create" step.
 */
export async function getSettings(userId: string): Promise<UserSettings> {
  // Ensure a row exists for this user
  await pool.query(
    `INSERT INTO user_settings (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  )
  const { rows } = await pool.query(
    `SELECT * FROM user_settings WHERE user_id = $1`,
    [userId]
  )
  return rows[0] as UserSettings
}

export async function updateSettings(
  userId: string,
  partial: Partial<Omit<UserSettings, 'user_id'>>
): Promise<UserSettings> {
  const allowed = ['disease_alerts', 'weather_warnings', 'irrigation_reminders', 'units', 'language'] as const
  const keys = (Object.keys(partial) as (typeof allowed[number])[]).filter(k => allowed.includes(k))
  if (keys.length === 0) {
    return getSettings(userId)
  }

  const setClauses = keys.map((k, i) => `${k} = $${i + 2}`).join(', ')
  const values = keys.map(k => (partial as Record<string, unknown>)[k])

  const { rows } = await pool.query(
    `UPDATE user_settings
     SET ${setClauses}
     WHERE user_id = $1
     RETURNING *`,
    [userId, ...values]
  )
  return rows[0] as UserSettings
}
