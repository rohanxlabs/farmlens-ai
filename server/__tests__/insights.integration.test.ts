import request from 'supertest'
import express from 'express'
import insightsRouter from '../routes/insights'
import { createSessionToken } from '../services/sessionToken'

jest.mock('../services/fieldRepository', () => ({ getFields: jest.fn() }))
jest.mock('../db', () => ({ getScans: jest.fn() }))
jest.mock('../services/weather', () => ({ fetchWeather: jest.fn() }))
jest.mock('../services/insightEngine', () => ({ generateInsights: jest.fn() }))
jest.mock('../services/insightNarrator', () => ({ narrateInsight: jest.fn() }))
jest.mock('../services/insightRepository', () => ({ saveInsights: jest.fn(), getInsights: jest.fn() }))

import { getFields } from '../services/fieldRepository'
import { getScans } from '../db'
const mockGetFields = getFields as jest.Mock
const mockGetScans = getScans as jest.Mock

const app = express()
app.use(express.json())
app.use('/api/insights', insightsRouter)
const token = createSessionToken({ id: 'insight-user', email: 'insight@test.local' })

describe('POST /api/insights/generate coordinates', () => {
  beforeEach(() => {
    mockGetFields.mockReset()
    mockGetScans.mockReset()
  })

  it.each([
    { lat: 91, lon: 0 },
    { lat: 10 },
    { lat: Number.NaN, lon: 20 },
  ])('rejects invalid coordinates before database reads: %o', async coordinates => {
    const response = await request(app)
      .post('/api/insights/generate')
      .set('Authorization', `Bearer ${token}`)
      .send(coordinates)

    expect(response.status).toBe(400)
    expect(mockGetFields).not.toHaveBeenCalled()
    expect(mockGetScans).not.toHaveBeenCalled()
  })
})
