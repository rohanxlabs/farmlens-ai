import { Router } from 'express'
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth'
import { createField, getFields, getField, refreshHealthScore, deleteField } from '../services/fieldRepository'
import { FIELD_NAME_MAX, CROP_NAME_MAX } from '../services/validation'

const router = Router()

// GET /api/fields — return all fields belonging to the authenticated user
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const fields = await getFields(req.user!.id)
    res.json(fields)
  } catch (err) {
    console.error('Error fetching fields:', (err as Error).message)
    res.status(500).json({ error: 'Failed to fetch fields' })
  }
})

// POST /api/fields — create a new field for the authenticated user
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  const { name, crop, acreage } = req.body

  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' })
  }
  if (typeof crop !== 'string' || !crop.trim()) {
    return res.status(400).json({ error: 'crop is required' })
  }
  if (name.trim().length > FIELD_NAME_MAX) {
    return res.status(400).json({ error: `Field name must be ${FIELD_NAME_MAX} characters or fewer` })
  }
  if (crop.trim().length > CROP_NAME_MAX) {
    return res.status(400).json({ error: `Crop name must be ${CROP_NAME_MAX} characters or fewer` })
  }
  if (acreage !== undefined && acreage !== null) {
    const n = Number(acreage)
    if (isNaN(n) || n < 0 || n > 1_000_000) {
      return res.status(400).json({ error: 'acreage must be a positive number' })
    }
  }

  try {
    const field = await createField(req.user!.id, {
      name: name.trim(),
      crop: crop.trim(),
      acreage: acreage !== undefined && acreage !== null ? Number(acreage) : null,
    })
    res.status(201).json(field)
  } catch (err) {
    console.error('Error creating field:', (err as Error).message)
    res.status(500).json({ error: 'Failed to create field' })
  }
})

// GET /api/fields/:id — return a single field owned by the authenticated user
router.get('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const field = await getField(req.user!.id, req.params.id)
    if (!field) {
      return res.status(404).json({ error: 'Field not found' })
    }
    res.json(field)
  } catch (err) {
    console.error('Error fetching field:', err)
    res.status(500).json({ error: 'Failed to fetch field' })
  }
})

// POST /api/fields/:id/refresh-health — simulate a satellite health-score pass.
// Nudges health_score by ±1–4, clamped 40–100. Stores previous value for insight engine.
// PLACEHOLDER: replace with real satellite/NDVI integration in a future tier.
router.post('/:id/refresh-health', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const updated = await refreshHealthScore(req.user!.id, req.params.id)
    if (!updated) {
      return res.status(404).json({ error: 'Field not found' })
    }
    res.json({
      id: updated.id,
      health_score: updated.health_score,
      previous_health_score: updated.previous_health_score,
    })
  } catch (err) {
    console.error('Error refreshing health score:', err)
    res.status(500).json({ error: 'Failed to refresh health score' })
  }
})

// DELETE /api/fields/:id — delete a field belonging to the authenticated user
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const deleted = await deleteField(req.user!.id, req.params.id)
    if (!deleted) {
      return res.status(404).json({ error: 'Field not found' })
    }
    res.json({ message: 'Field deleted' })
  } catch (err) {
    console.error('Error deleting field:', err)
    res.status(500).json({ error: 'Failed to delete field' })
  }
})

export default router
