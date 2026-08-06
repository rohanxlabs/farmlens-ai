import { hashImageBuffer, getCachedResult, setCachedResult, getCacheStats, clearCache } from '../services/scanCache'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'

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

beforeEach(() => clearCache())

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
  it('returns null on a cold cache miss', () => {
    expect(getCachedResult('nonexistent-hash')).toBeNull()
  })

  it('returns the stored result immediately after setting', () => {
    const hash = hashImageBuffer(buf1)
    setCachedResult(hash, fakeResult)
    const hit = getCachedResult(hash)
    expect(hit).toEqual(fakeResult)
  })

  it('returns null for a different hash after a set', () => {
    const hash1 = hashImageBuffer(buf1)
    const hash2 = hashImageBuffer(buf2)
    setCachedResult(hash1, fakeResult)
    expect(getCachedResult(hash2)).toBeNull()
  })

  it('returns null after clearCache is called', () => {
    const hash = hashImageBuffer(buf1)
    setCachedResult(hash, fakeResult)
    clearCache()
    expect(getCachedResult(hash)).toBeNull()
  })

  it('result retrieved from cache is deeply equal to the original', () => {
    const hash = hashImageBuffer(buf1)
    setCachedResult(hash, fakeResult)
    const hit = getCachedResult(hash)!
    expect(hit.disease).toBe(fakeResult.disease)
    expect(hit.confidence).toBe(fakeResult.confidence)
    expect(hit.treatment.pesticide).toBe(fakeResult.treatment.pesticide)
  })
})

describe('getCacheStats', () => {
  it('reports size 0 on empty cache', () => {
    expect(getCacheStats().size).toBe(0)
  })

  it('increments size after a set', () => {
    setCachedResult(hashImageBuffer(buf1), fakeResult)
    expect(getCacheStats().size).toBe(1)
  })

  it('returns maxEntries and ttlHours', () => {
    const stats = getCacheStats()
    expect(stats.maxEntries).toBeGreaterThan(0)
    expect(stats.ttlHours).toBeGreaterThan(0)
  })
})
