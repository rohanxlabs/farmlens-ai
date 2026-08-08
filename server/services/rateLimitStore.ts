/**
 * server/services/rateLimitStore.ts
 *
 * Returns the express-rate-limit store to use.
 *
 * When REDIS_URL is set in the environment, an ioredis-backed store is returned
 * so rate-limit counters survive server restarts and are shared across all
 * instances (required for multi-process or serverless deployments).
 *
 * When REDIS_URL is not set the default in-memory store is used — this is
 * fine for single-process development but MUST NOT be used in multi-instance
 * production without Redis.
 *
 * To enable:
 *   Add REDIS_URL=redis://... to your .env (or deployment secrets).
 *   Works with Upstash Redis (TLS URL), self-hosted Redis, or Redis Cloud.
 */

import type { Store } from 'express-rate-limit'
import logger from './logger'

let _store: Store | undefined = undefined

export function getRateLimitStore(): Store | undefined {
  if (_store !== undefined) return _store

  const redisUrl = process.env.REDIS_URL
  if (!redisUrl) {
    if (process.env.NODE_ENV === 'production') {
      logger.warn(
        'REDIS_URL is not set — rate-limit counters are in-memory and will not ' +
        'be shared across instances. Set REDIS_URL for production multi-instance deployments.'
      )
    }
    return undefined // express-rate-limit falls back to MemoryStore
  }

  try {
    // Dynamic require so the import is only resolved when Redis is actually configured.
    // This keeps the server bootable without Redis in development.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { RedisStore } = require('rate-limit-redis')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Redis = require('ioredis')

    const client = new Redis(redisUrl, {
      // Fail fast on connection error rather than hanging indefinitely
      connectTimeout: 5000,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    })

    client.on('error', (err: Error) => {
      logger.error({ err }, 'Redis client error (rate-limit store)')
    })
    client.on('connect', () => {
      logger.info('Rate-limit Redis store connected')
    })

    _store = new RedisStore({
      // rate-limit-redis v4 uses sendCommand
      sendCommand: (...args: string[]) => client.call(...args),
    })

    logger.info('Rate-limit store: Redis (shared across instances)')
    return _store
  } catch (err) {
    logger.error({ err }, 'Failed to initialise Redis rate-limit store — falling back to memory')
    return undefined
  }
}
