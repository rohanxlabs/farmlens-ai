import { Router } from 'express'
import { requireAuth, AuthedRequest } from '../middleware/auth'
import { getSettings, updateSettings } from '../services/settingsRepository'

const router = Router()

// GET /api/settings — returns user settings, creating defaults on first call
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const settings = await getSettings(req.user!.id)
    res.json(settings)
  } catch (err) {
    console.error('Error fetching settings:', err)
    res.status(500).json({ error: 'Failed to fetch settings' })
  }
})

// PATCH /api/settings — partial update of user settings
router.patch('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const updated = await updateSettings(req.user!.id, req.body)
    res.json(updated)
  } catch (err) {
    console.error('Error updating settings:', err)
    res.status(500).json({ error: 'Failed to update settings' })
  }
})

export default router
