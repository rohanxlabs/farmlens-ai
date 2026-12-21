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

jest.mock('../services/retrieval', () => ({
  retrieveRelevant: jest.fn().mockResolvedValue([]),
}))
import { retrieveRelevant } from '../services/retrieval'
const mockRetrieve = retrieveRelevant as jest.Mock

// ── Mock the cache ────────────────────────────────────────────────────────────
jest.mock('../services/scanCache', () => ({
  hashImageBuffer: jest.fn().mockReturnValue('deadbeef00000000'),
  getCachedResult: jest.fn().mockResolvedValue(null),   // miss by default (async)
  setCachedResult: jest.fn().mockResolvedValue(undefined),
  getCacheStats:   jest.fn().mockResolvedValue({ dbSize: 0, memSize: 0, maxMemEntries: 500, ttlHours: 24 }),
  clearCache:      jest.fn().mockResolvedValue(undefined),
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
const diseasedJsonContent = JSON.stringify({
  disease: 'Candidate: Early Blight',
  confidence: 70,
  severity: 'Medium',
  affectedArea: '20%',
  treatment: { pesticide: 'Example chemical', dosage: '2 ml/L', schedule: 'Weekly' },
  description: 'Visible concentric leaf spots.',
})

const fakeImageBuffer = Buffer.from('fake-image')

// Restore env vars after each test
const originalEnv = { ...process.env }
// Also mock logger and safety filter so they don't cause side-effects in tests
jest.mock('../services/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}))
jest.mock('../services/aiSafetyFilter', () => ({
  applySafetyFilter: jest.fn((result: unknown) => result),
}))

afterEach(() => {
  process.env = { ...originalEnv }
  mockPost.mockReset()
  mockRetrieve.mockReset()
  mockRetrieve.mockResolvedValue([])
  // Use mockClear (not mockReset) so the mockResolvedValue implementation is preserved
  mockGetCached.mockClear()
  mockGetCached.mockResolvedValue(null)
  mockSetCached.mockClear()
  mockSetCached.mockResolvedValue(undefined)
})

// ── Cache behaviour ───────────────────────────────────────────────────────────

describe('analyzeImage — cache', () => {
  it('returns cached result without calling axios when cache hits', async () => {
    const cachedResult = {
      disease: 'Healthy', confidence: 95, severity: 'None', affectedArea: '0%',
      treatment: { pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' },
      description: 'Cached.',
    }
    mockGetCached.mockResolvedValueOnce(cachedResult)

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(result).toEqual(cachedResult)
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('ignores legacy disease cache entries that lack the current advice metadata', async () => {
    mockGetCached.mockResolvedValueOnce({
      disease: 'Early Blight', confidence: 78, severity: 'Medium', affectedArea: '20%',
      treatment: { pesticide: 'Old cached chemical', dosage: '2 ml/L', schedule: 'Weekly' },
      description: 'Old cached answer with appended reference context.',
    })
    mockPost.mockResolvedValueOnce(fakeApiResponse(diseasedJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('stores result in cache after a successful API call', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(mockSetCached).toHaveBeenCalledWith(
      'deadbeef00000000',
      expect.objectContaining({ disease: 'Healthy' })
    )
  })

  it('bypasses both cache reads and writes when requested for evaluation', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    await analyzeImage(fakeImageBuffer, 'image/jpeg', undefined, { bypassCache: true })

    expect(mockGetCached).not.toHaveBeenCalled()
    expect(mockSetCached).not.toHaveBeenCalled()
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('returns successful model attribution directly from the provider call', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))
    const onModelCall = jest.fn()

    await analyzeImage(fakeImageBuffer, 'image/jpeg', undefined, { onModelCall })

    expect(onModelCall).toHaveBeenCalledWith(expect.objectContaining({
      model: 'google/gemma-4-31b-it:free',
      promptVersion: expect.any(String),
      latencyMs: expect.any(Number),
    }))
  })

  it('adds only non-chemical bullet guidance and cites the contributing knowledge source', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(diseasedJsonContent))
    mockRetrieve.mockResolvedValueOnce([{
      id: 1,
      source_file: 'tomato_early_blight_treatment.md',
      chunk_index: 0,
      content: [
        '- Irrigate at the base of the plant rather than overhead to keep foliage dry.',
        '- Rotate crops for two to three seasons.',
        '- Mancozeb 75WP at 2.0 g per litre every seven days.',
      ].join('\n'),
      similarity: 0.9,
    }])

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(mockRetrieve).toHaveBeenCalledWith(
      'Candidate: Early Blight non-chemical cultural integrated pest management',
      3,
      undefined
    )
    expect(result.managementAdvice).toEqual([
      'Irrigate at the base of the plant rather than overhead to keep foliage dry.',
      'Rotate crops for two to three seasons.',
    ])
    expect(result.sources).toEqual(['tomato_early_blight_treatment.md'])
    expect(result.description).toBe('Visible concentric leaf spots.')
  })

  it('returns a clear safe fallback when retrieval has no usable evidence', async () => {
    mockPost.mockResolvedValueOnce(fakeApiResponse(diseasedJsonContent))
    mockRetrieve.mockResolvedValueOnce([{
      id: 2,
      source_file: 'fungicide_reference.md',
      chunk_index: 1,
      content: '- Apply fungicide at 2 ml per litre every seven days.',
      similarity: 0.8,
    }])

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')

    expect(result.managementAdvice?.[0]).toMatch(/No source-supported non-chemical guidance/)
    expect(result.sources).toEqual([])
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

    // Both configured free models fail
    mockPost
      .mockRejectedValueOnce(rateLimitError)
      .mockRejectedValueOnce(rateLimitError)

    await expect(analyzeImage(fakeImageBuffer, 'image/jpeg')).rejects.toMatchObject({
      rateLimited: true,
    })
  })

  it('does not fall back on malformed-request errors (400)', async () => {
    delete process.env.OPENROUTER_PAID_MODEL
    delete process.env.OPENROUTER_VISION_MODEL

    const badRequest: any = new Error('bad request')
    badRequest.response = { status: 400, data: { error: { code: 400, message: 'Bad request' } } }
    mockPost.mockRejectedValueOnce(badRequest)

    await expect(analyzeImage(fakeImageBuffer, 'image/jpeg')).rejects.toThrow('Failed to analyze image with AI')
    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('falls back when the provider returns an availability status', async () => {
    delete process.env.OPENROUTER_PAID_MODEL
    delete process.env.OPENROUTER_VISION_MODEL

    const unavailable: any = new Error('provider unavailable')
    unavailable.response = { status: 503, data: { error: { message: 'Provider unavailable' } } }
    mockPost.mockRejectedValueOnce(unavailable)
    mockPost.mockResolvedValueOnce(fakeApiResponse(validJsonContent))

    const result = await analyzeImage(fakeImageBuffer, 'image/jpeg')
    expect(result.disease).toBe('Healthy')
    expect(mockPost).toHaveBeenCalledTimes(2)
  })
})
