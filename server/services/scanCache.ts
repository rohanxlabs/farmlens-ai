/**
 * server/services/scanCache.ts
 *
 * Persistent scan result cache — deduplicates identical image submissions.
 *
 * Strategy:
 *   - Key      : SHA-256 of the processed image buffer (computed by analyze route).
 *   - Primary  : PostgreSQL scan_cache table (survives restarts, shared across instances).
 *   - Fallback : in-memory LRU Map used when DB is unavailable (e.g. during tests
 *                or if the DB query throws). This ensures the server never crashes
 *                due to a cache layer failure.
 *   - TTL      : CACHE_TTL_MS (24 hours). Expired rows are cleaned up lazily on reads
 *                and by a periodic DB DELETE on the expires_at index.
 *
 * Why not Redis?
 *   The same PostgreSQL instance is already required for the application. Adding
 *   Redis purely for a performance cache adds operational complexity disproportionate
 *   to the benefit. For a high-traffic deployment Redis can replace this with a simple
 *   swap of the getCachedResult/setCachedResult implementation.
 */

import crypto from 'crypto'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'
import { pool } from '../db/pool'
import logger from './logger'

// ── Configuration ─────────────────────────────────────────────────────────────

/** How long a cached result is considered fresh (24 hours). */
const CACHE_TTL_MS   = 24 * 60 * 60 * 1000
/** In-memory fallback cap when DB is unavailable. */
const MEM_MAX        = 500

// ── In-memory fallback (LRU Map) ──────────────────────────────────────────────

interface MemEntry { result: DiseaseAnalysis; cachedAt: number }
const memStore = new Map<string, MemEntry>()

function memGet(hash: string): DiseaseAnalysis | null {
  const entry = memStore.get(hash)
  if (!entry) return null
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) { memStore.delete(hash); return null }
  // LRU: move to end
  memStore.delete(hash)
  memStore.set(hash, entry)
  return entry.result
}

function memSet(hash: string, result: DiseaseAnalysis): void {
  if (memStore.size >= MEM_MAX) {
    const oldest = memStore.keys().next().value
    if (oldest !== undefined) memStore.delete(oldest)
  }
  memStore.set(hash, { result, cachedAt: Date.now() })
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns a hex SHA-256 digest of the given buffer.
 * Called on the already sharp-processed buffer so differently-encoded
 * versions of the same visual image share the same cache key.
 */
export function hashImageBuffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/** Returns the cached analysis result, or null on miss / expired entry. */
export async function getCachedResult(imageHash: string): Promise<DiseaseAnalysis | null> {
  // DB lookup first
  try {
    const { rows } = await pool.query<{ result: DiseaseAnalysis }>(
      `SELECT result FROM scan_cache
       WHERE image_hash = $1 AND expires_at > NOW()`,
      [imageHash]
    )
    if (rows[0]) {
      return rows[0].result as DiseaseAnalysis
    }
    // Expired or missing — delete stale row if it exists (lazy eviction)
    await pool.query(`DELETE FROM scan_cache WHERE image_hash = $1 AND expires_at <= NOW()`, [imageHash])
    return null
  } catch (err) {
    logger.warn({ err, imageHash }, 'scan_cache DB read failed — falling back to memory cache')
    return memGet(imageHash)
  }
}

/** Stores a result in the DB cache (falls back to memory on DB error). */
export async function setCachedResult(imageHash: string, result: DiseaseAnalysis): Promise<void> {
  const expiresAt = new Date(Date.now() + CACHE_TTL_MS)
  try {
    await pool.query(
      `INSERT INTO scan_cache (image_hash, result, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (image_hash) DO UPDATE
         SET result = EXCLUDED.result,
             cached_at = NOW(),
             expires_at = EXCLUDED.expires_at`,
      [imageHash, JSON.stringify(result), expiresAt]
    )
    // Keep memory store warm so a subsequent in-process read is instant
    memSet(imageHash, result)
  } catch (err) {
    logger.warn({ err, imageHash }, 'scan_cache DB write failed — storing in memory fallback only')
    memSet(imageHash, result)
  }
}

/** Returns current cache statistics. */
export async function getCacheStats(): Promise<{
  dbSize: number | null
  memSize: number
  maxMemEntries: number
  ttlHours: number
}> {
  let dbSize: number | null = null
  try {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::int AS count FROM scan_cache WHERE expires_at > NOW()`
    )
    dbSize = Number(rows[0]?.count ?? 0)
  } catch {
    // DB unavailable — return null for dbSize
  }
  return {
    dbSize,
    memSize: memStore.size,
    maxMemEntries: MEM_MAX,
    ttlHours: CACHE_TTL_MS / (60 * 60 * 1000),
  }
}

/** Clears all entries — for use in tests. */
export async function clearCache(): Promise<void> {
  memStore.clear()
  try {
    await pool.query(`DELETE FROM scan_cache`)
  } catch {
    // ignore in test environments where DB may not exist
  }
}
