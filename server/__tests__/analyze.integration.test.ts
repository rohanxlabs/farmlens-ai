import request from 'supertest'
import express from 'express'
import analyzeRouter from '../routes/analyze'
import { createSessionToken } from '../services/sessionToken'

// ── Mock the pg pool (needed by sessionToken + saveScan) ─────────────────────
jest.mock('../db/pool', () => ({
  pool: { query: jest.fn() }
}))

// ── Mock sharp so we never need a real image binary in tests ──────────────────
jest.mock('sharp', () => {
  const chain = {
    resize: () => chain,
    jpeg:   () => chain,
    toBuffer: () => Promise.resolve(Buffer.from('fake-jpeg-data')),
  }
  return jest.fn(() => chain)
})

// ── Mock the AI service so tests never call the real API ──────────────────────
jest.mock('../services/groq', () => ({
  analyzeImage: jest.fn()
}))

// ── Mock saveScan and refreshHealthScore to avoid DB calls ────────────────────
// Jest resolves these without the .js extension in ts-jest context
jest.mock('../db', () => ({
  saveScan: jest.fn().mockResolvedValue({ id: 1 })
}))
jest.mock('../services/fieldRepository', () => ({
  refreshHealthScore: jest.fn().mockResolvedValue(null)
}))

import { analyzeImage } from '../services/groq'
const mockAnalyzeImage = analyzeImage as jest.Mock

const app = express()
app.use(express.json())
app.use('/api/analyze', analyzeRouter)

// Valid analysis result returned by the mocked AI service
const fakeResult = {
  disease: 'Early Blight',
  confidence: 88,
  severity: 'Medium',
  affectedArea: '30%',
  treatment: {
    pesticide: 'Mancozeb',
    dosage: '2g/L',
    schedule: 'Every 7 days for 3 weeks',
  },
  description: 'Early blight is a fungal disease. Treatment recommended.',
}

// JWT for all requests that need authentication
const token = createSessionToken({ id: 'user-analyze', email: 'scan@test.com' })
const authHeader = `Bearer ${token}`

// Minimal valid JPEG buffer (just non-empty, sharp is mocked)
const fakeImageBuffer = Buffer.from('fakejpeg')

// ── Authentication ────────────────────────────────────────────────────────────

describe('POST /api/analyze — authentication', () => {
  it('returns 401 when no token is provided', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(401)
  })

  it('returns 401 when an invalid token is provided', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', 'Bearer not-a-valid-jwt')
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(401)
  })
})

// ── Input validation ──────────────────────────────────────────────────────────

describe('POST /api/analyze — input validation', () => {
  it('returns 400 when no image is attached', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/image/i)
  })

  it('returns 400 when file type is not an allowed image MIME type', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', Buffer.from('data'), { filename: 'script.js', contentType: 'application/javascript' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/JPEG|PNG|WebP|GIF/i)
  })

  it('returns 400 when a PDF is submitted (wrong MIME type)', async () => {
    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', Buffer.from('%PDF-1.4'), { filename: 'doc.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(400)
  })
})

// ── Successful analysis ───────────────────────────────────────────────────────

describe('POST /api/analyze — successful scan', () => {
  beforeEach(() => mockAnalyzeImage.mockReset())

  it('returns 200 with the AI analysis result', async () => {
    mockAnalyzeImage.mockResolvedValue(fakeResult)

    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(200)
    expect(res.body.disease).toBe('Early Blight')
    expect(res.body.confidence).toBe(88)
    expect(res.body.severity).toBe('Medium')
    expect(res.body.treatment).toMatchObject({
      pesticide: 'Chemical recommendations are not provided by FarmLens.',
      dosage: 'N/A',
      schedule: 'N/A',
    })
  })

  it('passes a JPEG buffer to analyzeImage after sharp processing', async () => {
    mockAnalyzeImage.mockResolvedValue(fakeResult)

    await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })

    expect(mockAnalyzeImage).toHaveBeenCalledWith(
      expect.any(Buffer),
      'image/jpeg',
      'user-analyze'
    )
  })

  it('passes the optional fieldId from the form body', async () => {
    mockAnalyzeImage.mockResolvedValue(fakeResult)
    const { saveScan } = require('../db')
    saveScan.mockClear()

    await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .field('fieldId', 'field-xyz')
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })

    expect(saveScan).toHaveBeenCalledWith(
      'user-analyze',
      expect.objectContaining({ disease: 'Early Blight' }),
      'field-xyz'
    )
  })

  it('does not save a non-crop image as a field-health scan', async () => {
    mockAnalyzeImage.mockResolvedValue({
      ...fakeResult,
      disease: 'Not a crop image',
      confidence: 0,
      severity: 'None',
    })
    const { saveScan } = require('../db')
    saveScan.mockClear()

    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .field('fieldId', 'field-xyz')
      .attach('image', fakeImageBuffer, { filename: 'object.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(200)
    expect(res.body.disease).toBe('Not a crop image')
    expect(saveScan).not.toHaveBeenCalled()
  })
})

// ── AI service errors ─────────────────────────────────────────────────────────

describe('POST /api/analyze — AI service errors', () => {
  beforeEach(() => mockAnalyzeImage.mockReset())

  it('returns 503 when all AI models are rate-limited', async () => {
    const err: any = new Error('AI service is temporarily busy')
    err.rateLimited = true
    mockAnalyzeImage.mockRejectedValue(err)

    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(503)
  })

  it('returns 500 when the AI service throws an unexpected error', async () => {
    mockAnalyzeImage.mockRejectedValue(new Error('Network failure'))

    const res = await request(app)
      .post('/api/analyze')
      .set('Authorization', authHeader)
      .attach('image', fakeImageBuffer, { filename: 'crop.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(500)
  })
})
