/**
 * GET /api/ai/stats
 *
 * Returns aggregated ai_calls data so prompt accuracy, model latency,
 * and error rates can be tracked without manual SQL queries.
 *
 * Authentication: requires a valid access token (any user can query their
 * own stats; admin-level aggregate stats are only returned when the request
 * comes from a user with the internal eval email, or when NODE_ENV !== production).
 *
 * Response shape:
 * {
 *   promptVersions: [
 *     { promptVersion, calls, successes, successRate, avgLatencyMs },
 *     ...
 *   ],
 *   modelBreakdown: [
 *     { model, calls, successes, successRate, avgLatencyMs },
 *     ...
 *   ],
 *   last7Days: [
 *     { date, calls, successes },
 *     ...
 *   ],
 *   cache: { size, maxEntries, ttlHours }
 * }
 */

import { Router } from 'express'
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth'
import { pool } from '../db/pool'
import { getCacheStats } from '../services/scanCache'
import logger from '../services/logger'

const router = Router()

// GET /api/ai/stats
router.get('/stats', requireAuth, async (req: AuthedRequest, res) => {
  try {
    // In production, only return aggregate stats to the internal eval user
    // or in non-production environments. Other users get their personal stats only.
    const isPrivileged =
      process.env.NODE_ENV !== 'production' ||
      req.user!.email === 'eval@farmlens.internal'

    // Use a parameterised value ($2 / $3) so the user ID is NEVER interpolated
    // into the query string — prevents SQL injection regardless of ID content.
    // Privileged queries pass NULL and match via "user_id = $N OR $N IS NULL".
    const filterUserId: string | null = isPrivileged ? null : req.user!.id

    // ── By prompt version ────────────────────────────────────────────────────
    const { rows: promptVersions } = await pool.query(
      `SELECT
        COALESCE(prompt_version, 'unknown') AS "promptVersion",
        COUNT(*)::int                        AS calls,
        SUM(CASE WHEN success THEN 1 ELSE 0 END)::int AS successes,
        ROUND(
          100.0 * SUM(CASE WHEN success THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0),
          1
        )::float                              AS "successRate",
        ROUND(AVG(latency_ms))::int           AS "avgLatencyMs"
      FROM ai_calls
      WHERE call_type = 'vision_analysis'
        AND ($1::uuid IS NULL OR user_id = $1::uuid)
      GROUP BY prompt_version
      ORDER BY calls DESC`,
      [filterUserId]
    )

    // ── By model ─────────────────────────────────────────────────────────────
    const { rows: modelBreakdown } = await pool.query(
      `SELECT
        model,
        COUNT(*)::int                        AS calls,
        SUM(CASE WHEN success THEN 1 ELSE 0 END)::int AS successes,
        ROUND(
          100.0 * SUM(CASE WHEN success THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0),
          1
        )::float                              AS "successRate",
        ROUND(AVG(latency_ms))::int           AS "avgLatencyMs"
      FROM ai_calls
      WHERE call_type = 'vision_analysis'
        AND ($1::uuid IS NULL OR user_id = $1::uuid)
      GROUP BY model
      ORDER BY calls DESC`,
      [filterUserId]
    )

    // ── Last 7 days (UTC day buckets) ─────────────────────────────────────────
    const { rows: last7Days } = await pool.query(
      `SELECT
        DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')::date::text AS date,
        COUNT(*)::int                        AS calls,
        SUM(CASE WHEN success THEN 1 ELSE 0 END)::int AS successes
      FROM ai_calls
      WHERE call_type = 'vision_analysis'
        AND created_at >= NOW() - INTERVAL '7 days'
        AND ($1::uuid IS NULL OR user_id = $1::uuid)
      GROUP BY 1
      ORDER BY 1 ASC`,
      [filterUserId]
    )

    const cache = await getCacheStats()
    res.json({
      promptVersions,
      modelBreakdown,
      last7Days,
      cache,
    })
  } catch (err) {
    logger.error({ err }, 'Error fetching AI stats')
    res.status(500).json({ error: 'Failed to fetch AI stats' })
  }
})

export default router
