import { Router } from 'express'
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth'
import { getSettings, updateSettings } from '../services/settingsRepository'
import { ALLOWED_UNITS, ALLOWED_LANGUAGES } from '../services/validation'
import logger from '../services/logger'

const router = Router()

// GET /api/settings — returns user settings, creating defaults on first call
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const settings = await getSettings(req.user!.id)
    res.json(settings)
  } catch (err) {
    logger.error({ err }, 'Error fetching settings')
    res.status(500).json({ error: 'Failed to fetch settings' })
  }
})

// PATCH /api/settings — partial update of user settings
router.patch('/', requireAuth, async (req: AuthedRequest, res) => {
  const body = req.body as Record<string, unknown>

  // Validate only the fields that were sent; reject invalid values immediately.
  if ('units' in body && !ALLOWED_UNITS.includes(body.units as never)) {
    return res.status(400).json({
      error: `units must be one of: ${ALLOWED_UNITS.join(', ')}`,
    })
  }
  if ('language' in body && !ALLOWED_LANGUAGES.includes(body.language as never)) {
    return res.status(400).json({
      error: `language must be one of: ${ALLOWED_LANGUAGES.join(', ')}`,
    })
  }
  // Boolean fields: coerce any truthy string to boolean to handle form-encoded bodies
  const BOOL_KEYS = ['disease_alerts', 'weather_warnings', 'irrigation_reminders'] as const
  for (const key of BOOL_KEYS) {
    if (key in body && typeof body[key] !== 'boolean') {
      return res.status(400).json({ error: `${key} must be a boolean` })
    }
  }

  try {
    const updated = await updateSettings(req.user!.id, req.body)
    res.json(updated)
  } catch (err) {
    logger.error({ err }, 'Error updating settings')
    res.status(500).json({ error: 'Failed to update settings' })
  }
})

export default router
