import { Router } from 'express'
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth'
import { getFields } from '../services/fieldRepository'
import { getScans } from '../db'
import { fetchWeather } from '../services/weather'
import { generateInsights } from '../services/insightEngine'
import { narrateInsight } from '../services/insightNarrator'
import { saveInsights, getInsights } from '../services/insightRepository'
import logger from '../services/logger'
import { validateCoordinates } from '../services/coordinates'

const router = Router()

// POST /api/insights/generate
// Fetches current fields, recent scans, and weather for the user,
// runs the deterministic rule engine, persists the results, and returns them.
// Weather defaults to a neutral/low-risk set if no lat/lon are provided,
// or if the weather fetch fails — rules that require real weather simply won't fire.
router.post('/generate', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id

    const body = typeof req.body === 'object' && req.body !== null
      ? req.body as { lat?: unknown; lon?: unknown }
      : {}
    const coordinates = validateCoordinates(body.lat, body.lon)
    if (coordinates.status === 'invalid') {
      return res.status(400).json({ error: coordinates.message })
    }

    // Load fields + all recent scans (up to 200 so rule engine has enough history)
    const [fields, scans] = await Promise.all([
      getFields(userId),
      getScans(userId, { limit: 200 }),
    ])

    // Weather: use lat/lon from request body if provided, otherwise use a
    // neutral default that won't trigger weather-dependent rules.
    let weather = {
      temperature: 25,
      feelsLike: 25,
      humidity: 45,
      windSpeed: 10,
      precipitationProbability: 0,
      weatherCode: 0,
      isDay: true,
    }
    if (coordinates.status === 'valid') {
      try {
        weather = await fetchWeather(coordinates.lat, coordinates.lon)
      } catch {
        // Weather fetch failed — proceed with neutral defaults
      }
    }

    const rawInsights = generateInsights(fields, scans, weather)

    // Narrate each insight concurrently — failures produce the static fallback
    const insights = await Promise.all(
      rawInsights.map(async (ins) => {
        const narrative = await narrateInsight(ins.ruleTriggered, ins.message, userId)
        return { ...ins, narrative }
      })
    )

    await saveInsights(userId, insights)

    // Return the freshly generated insights from the DB so created_at is accurate
    const saved = await getInsights(userId, { limit: insights.length + 1 })
    res.json(saved)
  } catch (err) {
    logger.error({ err }, 'Error generating insights')
    res.status(500).json({ error: 'Failed to generate insights' })
  }
})

// GET /api/insights
// Returns saved insights for the authenticated user, newest-first.
// Optional ?fieldId= to filter by field. Optional ?limit= (default 50).
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId.trim()
      ? req.query.fieldId.trim()
      : undefined
    const limitRaw = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : NaN
    const limit = !isNaN(limitRaw) && limitRaw > 0 ? limitRaw : undefined

    const insights = await getInsights(req.user!.id, { fieldId, limit })
    res.json(insights)
  } catch (err) {
    logger.error({ err }, 'Error fetching insights')
    res.status(500).json({ error: 'Failed to fetch insights' })
  }
})

export default router
