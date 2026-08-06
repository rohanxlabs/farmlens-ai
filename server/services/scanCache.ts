/**
 * Scan result cache — deduplicates identical image submissions.
 *
 * Strategy:
 *   - Key  : SHA-256 of the processed image buffer (computed by analyze route).
 *   - Store: in-memory LRU Map (capped at MAX_ENTRIES).
 *   - TTL  : CACHE_TTL_MS — entries older than this are treated as a miss.
 *
 * Why in-memory only (no Redis, no DB)?
 *   The cache is a pure performance optimisation. A miss (e.g. on server restart)
 *   just causes one extra API call — no data loss, no user-visible error.
 *   A Redis dependency would add ops complexity for a solo/small-team deployment.
 *
 * Typical hit rate:
 *   Farmers often re-upload the same photo multiple times within a session
 *   (network retry, accidental double-tap). This cache prevents those duplicate
 *   calls from consuming free-tier API quota.
 */

import crypto from 'crypto'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'

// ── Configuration ─────────────────────────────────────────────────────────────

/** Maximum number of entries kept in memory. Oldest is evicted when exceeded. */
const MAX_ENTRIES  = 500
/** How long a cached result is considered fresh (24 hours). */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

// ── Internal store ────────────────────────────────────────────────────────────

interface CacheEntry {
  result:    DiseaseAnalysis
  cachedAt:  number  // epoch ms
}

// Insertion-ordered Map — oldest entry is always Map.keys().next()
const store = new Map<string, CacheEntry>()

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns a hex SHA-256 digest of the given buffer.
 * Call this on the *processed* buffer (after sharp re-encoding) so that
 * differently-encoded versions of the same visual image share the same key.
 */
export function hashImageBuffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/** Returns the cached analysis result, or null on a miss / expired entry. */
export function getCachedResult(imageHash: string): DiseaseAnalysis | null {
  const entry = store.get(imageHash)
  if (!entry) return null

  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    store.delete(imageHash)
    return null
  }

  // Move to end (most-recently-used) to keep LRU ordering correct
  store.delete(imageHash)
  store.set(imageHash, entry)
  return entry.result
}

/** Stores a result. Evicts the oldest entry if the store is at capacity. */
export function setCachedResult(imageHash: string, result: DiseaseAnalysis): void {
  // Evict oldest entry when at capacity
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value
    if (oldestKey !== undefined) store.delete(oldestKey)
  }
  store.set(imageHash, { result, cachedAt: Date.now() })
}

/** Returns current cache statistics (useful for the /api/ai/stats endpoint). */
export function getCacheStats(): { size: number; maxEntries: number; ttlHours: number } {
  return {
    size: store.size,
    maxEntries: MAX_ENTRIES,
    ttlHours: CACHE_TTL_MS / (60 * 60 * 1000),
  }
}

/** Clears all entries — exposed for use in tests. */
export function clearCache(): void {
  store.clear()
}
