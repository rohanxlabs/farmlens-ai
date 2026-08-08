/**
 * scanCache unit tests.
 *
 * The DB-backed functions fall back to the in-memory store when the pool
 * throws. We mock the pool to control both success and failure paths.
 */

// ── Mock pool so DB calls are controlled ─────────────────────────────────────
jest.mock('../db/pool', () => ({
  pool: { query: jest.fn() }
}))

import { pool } from '../db/pool'
import { hashImageBuffer, getCachedResult, setCachedResult, getCacheStats, clearCache } from '../services/scanCache'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'

const mockQuery = pool.query as jest.Mock

const fakeResult: DiseaseAnalysis = {
  disease: 'Early Blight',
  confidence: 88,
  severity: 'Medium',
  affectedArea: '30%',
  treatment: { pesticide: 'Mancozeb', dosage: '2g/L', schedule: 'Weekly' },
  description: 'Test description.',
}

const buf1 = Buffer.from('image-data-one')
const buf2 = Buffer.from('image-data-two')

beforeEach(async () => {
  mockQuery.mockReset()
  // clearCache wipes memory store; DB query is mocked
  mockQuery.mockResolvedValueOnce({ rows: [] }) // DELETE scan_cache
  await clearCache()
})

describe('hashImageBuffer', () => {
  it('returns a 64-character hex string (SHA-256)', () => {
    const h = hashImageBuffer(buf1)
    expect(typeof h).toBe('string')
    expect(h).toHaveLength(64)
    expect(/^[0-9a-f]+$/.test(h)).toBe(true)
  })

  it('returns the same hash for the same buffer content', () => {
    const copy = Buffer.from('image-data-one')
    expect(hashImageBuffer(buf1)).toBe(hashImageBuffer(copy))
  })

  it('returns different hashes for different buffers', () => {
    expect(hashImageBuffer(buf1)).not.toBe(hashImageBuffer(buf2))
  })
})

describe('getCachedResult / setCachedResult', () => {
  it('returns null on a cold DB miss', async () => {
    // DB returns no rows, then a no-op DELETE for stale cleanup
    mockQuery
      .mockResolvedValueOnce({ rows: [] })  // SELECT
      .mockResolvedValueOnce({ rows: [] })  // DELETE stale (no-op)
    expect(await getCachedResult('nonexistent-hash')).toBeNull()
  })

  it('falls back to memory when DB throws on read', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    // Memory store is empty — should return null
    expect(await getCachedResult('some-hash')).toBeNull()
  })

  it('returns stored result from DB on cache hit', async () => {
    const hash = hashImageBuffer(buf1)
    // Simulate DB returning the stored result
    mockQuery.mockResolvedValueOnce({ rows: [{ result: fakeResult }] })
    const hit = await getCachedResult(hash)
    expect(hit).toEqual(fakeResult)
  })

  it('falls back to memory store when DB write throws', async () => {
    const hash = hashImageBuffer(buf1)
    // DB write fails — should write to memory instead
    mockQuery.mockRejectedValueOnce(new Error('DB write failed'))
    await setCachedResult(hash, fakeResult)

    // DB now also fails — should return from memory fallback
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const hit = await getCachedResult(hash)
    expect(hit).toEqual(fakeResult)
  })

  it('stores result in DB and returns it on next hit', async () => {
    const hash = hashImageBuffer(buf1)
    // SET: DB upsert succeeds
    mockQuery.mockResolvedValueOnce({ rows: [] })
    await setCachedResult(hash, fakeResult)

    // GET: DB returns the stored row
    mockQuery.mockResolvedValueOnce({ rows: [{ result: fakeResult }] })
    const hit = await getCachedResult(hash)
    expect(hit).toEqual(fakeResult)
  })
})

describe('getCacheStats', () => {
  it('reports dbSize from DB count query', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '3' }] })
    const stats = await getCacheStats()
    expect(stats.dbSize).toBe(3)
  })

  it('reports null dbSize when DB is unavailable', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const stats = await getCacheStats()
    expect(stats.dbSize).toBeNull()
  })

  it('returns maxMemEntries and ttlHours', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: '0' }] })
    const stats = await getCacheStats()
    expect(stats.maxMemEntries).toBeGreaterThan(0)
    expect(stats.ttlHours).toBeGreaterThan(0)
  })
})
