import { Pool } from 'pg'
import dotenv from 'dotenv'
dotenv.config()

// Strip sslmode and unsupported params from the URL — ssl is configured
// explicitly via the ssl option to avoid pg's legacy-mode warnings.
const rawUrl = process.env.DATABASE_URL || ''
const cleanUrl = rawUrl
  .replace(/[?&]sslmode=[^&]*/g, (m) => m.startsWith('?') ? '?' : '')
  .replace(/[?&]channel_binding=[^&]*/g, (m) => m.startsWith('?') ? '?' : '')
  .replace(/\?$/, '')

export const pool = new Pool({
  connectionString: cleanUrl || undefined,
  ssl: cleanUrl ? { rejectUnauthorized: false } : undefined,
  // Prevent exhausting the Neon serverless connection limit (default is unlimited)
  max: 10,
  // How long (ms) to wait for a free connection before throwing
  connectionTimeoutMillis: 10_000,
  // How long (ms) an idle connection is kept before being closed
  idleTimeoutMillis: 30_000,
})
