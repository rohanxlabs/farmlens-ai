/**
 * Unit tests for the openrouter service model-selection and cache behaviour.
 *
 * We mock axios and scanCache so no real HTTP calls are made.
 * The tests verify:
 *   1. Paid model runs first when OPENROUTER_PAID_MODEL is set.
 *   2. Free models are used as fallback when no paid model is configured.
 *   3. A cache hit short-circuits the axios call entirely.
 *   4. A successful result is stored in the cache.
 */

// ── Mock the pool (aiCallLogger imports it) ───────────────────────────────────
jest.mock('../db/pool', () => ({
  pool: { query: jest.fn().mockResolvedValue({ rows: [] }) }
}))

// ── Mock axios ────────────────────────────────────────────────────────────────
jest.mock('axios')
import axios from 'axios'
const mockPost = axios.post as jest.Mock

// ── Mock the cache ────────────────────────────────────────────────────────────
jest.mock('../services/scanCache', () => ({
  hashImageBuffer: jest.fn().mockReturnValue('deadbeef00000000'),
  getCachedResult: jest.fn().mockReturnValue(null),   // miss by default
  setCachedResult: jest.fn(),
  getCacheStats:   jest.fn().mockReturnValue({ size: 0, maxEntries: 500, ttlHours: 24 }),
  clearCache:      jest.fn(),
}))

import { getCachedResult, setCachedResult } from '../services/scanCache'
const mockGetCached = getCachedResult as jest.Mock
const mockSetCached = setCachedResult as jest.Mock

import { analyzeImage } from '../services/openrouter'

// ── Helpers ───────────────────────────────────────────────────────────────────

const fakeApiResponse = (content: string) => ({
  data: {
    choices: [{ message: { content } }]
  }
})

const validJsonContent = JSON.stringify({
  disease: 'Healthy',
  confidence: 95,
  severity: 'None',
  affectedArea: '0%',
  treatment: { pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' },
  description: 'Plant is healthy. No action needed.',
})

const fakeImageBuffer = Buffer.from('fake-image')

// Restore env vars after each test
const originalEnv = { ...process.env }
afterEach(() => {
  process.env = { ...originalEnv }
  mockPost.mockReset()
  mockGetCached.mockReturnValue(null)
  mockSetCached.mockReset()
})

// ── Cache behaviour ───────────────────────────────────────────────────────────

describe('analyzeImage — cache', () => {
  it('returns cached result without calling axios when cache hits', async () => {
    const cachedResult = {
      disease: 'Healthy', confidence: 95, severity: 'None', affectedArea: '0%',
      treatment: { pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' },
      description: 'Cached.',
    }
    mockGetCached.mockReturnValueOnce(cachedResult)

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(result).toEqual(cachedResult)
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('stores result in cache after a successful API call', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(mockSetCached).toHaveBeenCalledWith(
      'deadbeef00000000',
      expect.objectContaining({ disease: 'Healthy' })
    )
  })
})

// ── Model selection ───────────────────────────────────────────────────────────

describe('analyzeImage — model selection', () => {
  it('uses only free models when OPENROUTER_PAID_MODEL is not set', async () => {
    delete process.env.OPENROUTER_PAID_MODEL
    delete process.env.OPENROUTER_VISION_MODEL
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg')

    const calledModel = mockPost.mock.calls[0][1].model as string
    expect(calledModel).toMatch(/:free$/)
  })

  it('calls paid model first when OPENROUTER_PAID_MODEL is a non-free model', async () => {
    process.env.OPENROUTER_PAID_MODEL = 'google/gemini-2.0-flash-001'
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg')

    const calledModel = mockPost.mock.calls[0][1].model as string
    expect(calledModel).toBe('google/gemini-2.0-flash-001')
  })

  it('falls back to free model when paid model is rate-limited (429)', async () => {
    process.env.OPENROUTER_PAID_MODEL = 'google/gemini-2.0-flash-001'

    // First call: 429 on paid model
    const rateLimitError: any = new Error('rate limited')
    rateLimitError.response = { data: { error: { code: 429, message: 'Rate limited' } } }
    mockPost.mockRejectedValueOnce(rateLimitError)

    // Second call: success on first free model
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(result.disease).toBe('Healthy')
    expect(mockPost).toHaveBeenCalledTimes(2)

    const firstModel  = mockPost.mock.calls[0][1].model as string
    const secondModel = mockPost.mock.calls[1][1].model as string
    expect(firstModel).toBe('google/gemini-2.0-flash-001')
    expect(secondModel).toMatch(/:free$/)
  })

  it('throws rateLimited error when all models fail', async () => {
    delete process.env.OPENROUTER_PAID_MODEL
    delete process.env.OPENROUTER_VISION_MODEL

    const rateLimitError: any = new Error('rate limited')
    rateLimitError.response = { data: { error: { code: 429, message: 'Rate limited' } } }

    // All 3 free models fail
    mockPost
      .mockRejectedValueOnce(rateLimitError)
      .mockRejectedValueOnce(rateLimitError)
      .mockRejectedValueOnce(rateLimitError)

    await expect(analyzeImage(fakeImageBuffer, 'image/jpeg')).rejects.toMatchObject({
      rateLimited: true,
    })
  })
})
