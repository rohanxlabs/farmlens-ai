import request from 'supertest'
import express from 'express'
import aiRouter from '../routes/ai'
import { createSessionToken } from '../services/sessionToken'

// ── Mock the pg pool ─────────────────────────────────────────────────────────
jest.mock('../db/pool', () => ({
  pool: { query: jest.fn() }
}))
// ── Mock scanCache so tests don't depend on in-memory state ──────────────────
jest.mock('../services/scanCache', () => ({
  getCacheStats: jest.fn().mockResolvedValue({ dbSize: 5, memSize: 0, maxMemEntries: 500, ttlHours: 24 })
}))

import { pool } from '../db/pool'
const mockQuery = pool.query as jest.Mock

const app = express()
app.use(express.json())
app.use('/api/ai', aiRouter)

const token = createSessionToken({ id: 'user-ai', email: 'farmer@test.com' })
const authHeader = `Bearer ${token}`

// Fake rows returned for each of the three queries in the stats handler
const fakePromptVersions = [
  { promptVersion: 'v2', calls: 120, successes: 110, successRate: 91.7, avgLatencyMs: 1840 },
  { promptVersion: 'v1', calls: 80,  successes: 65,  successRate: 81.3, avgLatencyMs: 2100 },
]
const fakeModelBreakdown = [
  { model: 'google/gemini-2.0-flash-001', calls: 100, successes: 98, successRate: 98.0, avgLatencyMs: 1200 },
  { model: 'google/gemma-4-31b-it:free',  calls:  80, successes: 62, successRate: 77.5, avgLatencyMs: 2800 },
]
const fakeLast7Days = [
  { date: '2025-01-01', calls: 30, successes: 28 },
  { date: '2025-01-02', calls: 45, successes: 42 },
]

describe('GET /api/ai/stats', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    // Three queries fire in sequence: promptVersions, modelBreakdown, last7Days
    mockQuery
      .mockResolvedValueOnce({ rows: fakePromptVersions })
      .mockResolvedValueOnce({ rows: fakeModelBreakdown })
      .mockResolvedValueOnce({ rows: fakeLast7Days })
  })

  it('returns 401 when no token is provided', async () => {
    const res = await request(app).get('/api/ai/stats')
    expect(res.status).toBe(401)
  })

  it('returns 200 with stats payload for a valid token', async () => {
    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('promptVersions')
    expect(res.body).toHaveProperty('modelBreakdown')
    expect(res.body).toHaveProperty('last7Days')
    expect(res.body).toHaveProperty('cache')
  })

  it('response contains correct promptVersions data', async () => {
    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.body.promptVersions).toHaveLength(2)
    expect(res.body.promptVersions[0].promptVersion).toBe('v2')
    expect(res.body.promptVersions[0].calls).toBe(120)
    expect(res.body.promptVersions[0].successRate).toBe(91.7)
  })

  it('response contains correct modelBreakdown data', async () => {
    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.body.modelBreakdown).toHaveLength(2)
    expect(res.body.modelBreakdown[0].model).toBe('google/gemini-2.0-flash-001')
  })

  it('response contains correct last7Days data', async () => {
    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.body.last7Days).toHaveLength(2)
    expect(res.body.last7Days[0].date).toBe('2025-01-01')
  })

  it('response includes cache stats', async () => {
    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.body.cache).toEqual({ dbSize: 5, memSize: 0, maxMemEntries: 500, ttlHours: 24 })
  })

  it('returns 500 when the DB query fails', async () => {
    // beforeEach already queued 3 successful mocks; reset so the rejection
    // fires on the very first query instead of after the successes
    mockQuery.mockReset()
    mockQuery.mockRejectedValueOnce(new Error('DB connection lost'))

    const res = await request(app)
      .get('/api/ai/stats')
      .set('Authorization', authHeader)

    expect(res.status).toBe(500)
    expect(res.body.error).toMatch(/failed/i)
  })
})
