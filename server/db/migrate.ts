/**
 * server/db/migrate.ts — lightweight migration runner
 *
 * Migrations are plain SQL strings registered in order. The runner tracks
 * which have been applied in a `schema_migrations` table so each migration
 * runs exactly once, regardless of how many times the server restarts.
 *
 * Usage: call `runMigrations()` once at startup (replaces the old initDB
 * DDL-on-every-boot approach). Adding new migrations is always additive:
 * append a new entry to the MIGRATIONS array and deploy.
 *
 * Philosophy:
 *  - No external dependencies (no Flyway, no node-pg-migrate).
 *  - Each migration runs inside a transaction so a partial failure does not
 *    leave the DB in a broken state.
 *  - Forward-only: no down migrations (safe for production SaaS).
 */

import { pool } from './pool'

// ── Migration record ───────────────────────────────────────────────────────────

interface Migration {
  /** Unique, monotonically increasing version string. Format: NNNN_<slug> */
  version: string
  /** Human-readable description shown in logs */
  description: string
  /** One or more SQL statements to execute (separated by semicolons is fine;
   *  each string is executed via client.query() individually). */
  up: string[]
}

// ── Migration list — append only, never edit existing entries ─────────────────

const MIGRATIONS: Migration[] = [
  {
    version: '0001_create_users',
    description: 'Create users table',
    up: [`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0002_users_email_verified',
    description: 'Add email_verified column to users',
    up: [`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE
    `],
  },
  {
    version: '0003_create_scans',
    description: 'Create scans table (without FK — safe for fresh DBs)',
    up: [`
      CREATE TABLE IF NOT EXISTS scans (
        id SERIAL PRIMARY KEY,
        disease VARCHAR(255) NOT NULL,
        confidence INTEGER NOT NULL,
        severity VARCHAR(50) NOT NULL,
        affected_area VARCHAR(255),
        pesticide VARCHAR(255),
        dosage VARCHAR(255),
        schedule VARCHAR(255),
        description TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `],
  },
  {
    version: '0004_scans_user_id',
    description: 'Add user_id column to scans (nullable for existing rows)',
    up: [`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'scans' AND column_name = 'user_id'
        ) THEN
          ALTER TABLE scans ADD COLUMN user_id UUID;
        ELSIF (
          SELECT data_type FROM information_schema.columns
          WHERE table_name = 'scans' AND column_name = 'user_id'
        ) != 'uuid' THEN
          DELETE FROM scans
            WHERE user_id IS NOT NULL
              AND user_id::text NOT IN (SELECT id::text FROM users);
          ALTER TABLE scans ALTER COLUMN user_id TYPE UUID USING user_id::uuid;
        END IF;
      END
      $$
    `],
  },
  {
    version: '0005_purge_anonymous_scans',
    description: 'Purge anonymous scans so FK constraint can be applied',
    up: [`DELETE FROM scans WHERE user_id IS NULL`],
  },
  {
    version: '0006_scans_user_id_fk',
    description: 'Add FK constraint scans.user_id → users.id',
    up: [`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'scans_user_id_fkey'
            AND table_name = 'scans'
        ) THEN
          ALTER TABLE scans
            ADD CONSTRAINT scans_user_id_fkey
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
        END IF;
      END
      $$
    `],
  },
  {
    version: '0007_scans_user_id_not_null',
    description: 'Enforce NOT NULL on scans.user_id',
    up: [`ALTER TABLE scans ALTER COLUMN user_id SET NOT NULL`],
  },
  {
    version: '0008_create_fields',
    description: 'Create fields table',
    up: [`
      CREATE TABLE IF NOT EXISTS fields (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        crop TEXT NOT NULL,
        acreage NUMERIC,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0009_scans_field_id',
    description: 'Add field_id column to scans (nullable)',
    up: [`
      ALTER TABLE scans ADD COLUMN IF NOT EXISTS field_id UUID
    `],
  },
  {
    version: '0010_scans_field_id_fk',
    description: 'Add FK constraint scans.field_id → fields.id',
    up: [`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'scans_field_id_fkey'
            AND table_name = 'scans'
        ) THEN
          ALTER TABLE scans
            ADD CONSTRAINT scans_field_id_fkey
            FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE SET NULL;
        END IF;
      END
      $$
    `],
  },
  {
    version: '0011_fields_health_score',
    description: 'Add health_score column to fields',
    up: [`
      ALTER TABLE fields ADD COLUMN IF NOT EXISTS health_score NUMERIC DEFAULT 80
    `],
  },
  {
    version: '0012_fields_previous_health_score',
    description: 'Add previous_health_score column to fields',
    up: [`
      ALTER TABLE fields ADD COLUMN IF NOT EXISTS previous_health_score NUMERIC
    `],
  },
  {
    version: '0013_create_insights',
    description: 'Create insights table',
    up: [`
      CREATE TABLE IF NOT EXISTS insights (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        field_id UUID REFERENCES fields(id) ON DELETE SET NULL,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        why_text TEXT NOT NULL,
        signals TEXT[] NOT NULL DEFAULT '{}',
        confidence INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0014_create_user_settings',
    description: 'Create user_settings table',
    up: [`
      CREATE TABLE IF NOT EXISTS user_settings (
        user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        disease_alerts BOOLEAN DEFAULT true,
        weather_warnings BOOLEAN DEFAULT true,
        irrigation_reminders BOOLEAN DEFAULT false,
        units TEXT DEFAULT 'metric',
        language TEXT DEFAULT 'en'
      )
    `],
  },
  {
    version: '0015_create_ai_calls',
    description: 'Create ai_calls table',
    up: [`
      CREATE TABLE IF NOT EXISTS ai_calls (
        id SERIAL PRIMARY KEY,
        user_id UUID REFERENCES users ON DELETE SET NULL,
        call_type TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_version TEXT,
        success BOOLEAN NOT NULL,
        latency_ms INTEGER NOT NULL,
        error_message TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0016_create_refresh_tokens',
    description: 'Create refresh_tokens table',
    up: [`
      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0017_create_auth_tokens',
    description: 'Create auth_tokens table (email verification + reset)',
    up: [`
      CREATE TABLE IF NOT EXISTS auth_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0018_idx_refresh_tokens',
    description: 'Index for fast refresh token lookups',
    up: [`
      CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash
        ON refresh_tokens (token_hash)
    `],
  },
  {
    version: '0019_idx_auth_tokens',
    description: 'Index for fast auth token lookups',
    up: [`
      CREATE INDEX IF NOT EXISTS idx_auth_tokens_token_hash
        ON auth_tokens (token_hash)
    `],
  },
  {
    version: '0020_performance_indexes',
    description: 'Performance indexes on frequently queried foreign keys',
    up: [
      `CREATE INDEX IF NOT EXISTS idx_scans_user_id_created
         ON scans (user_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_scans_field_id_created
         ON scans (field_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_insights_user_id_created
         ON insights (user_id, created_at DESC)`,
    ],
  },
  {
    version: '0021_create_login_attempts',
    description: 'Create login_attempts table (DB-backed login throttle)',
    up: [`
      CREATE TABLE IF NOT EXISTS login_attempts (
        email        TEXT PRIMARY KEY,
        failures     INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        updated_at   TIMESTAMPTZ DEFAULT NOW()
      )
    `],
  },
  {
    version: '0022_create_scan_cache',
    description: 'Create scan_cache table (persistent cross-restart image deduplication cache)',
    up: [`
      CREATE TABLE IF NOT EXISTS scan_cache (
        image_hash  TEXT PRIMARY KEY,
        result      JSONB NOT NULL,
        cached_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at  TIMESTAMPTZ NOT NULL
      )
    `,
    `CREATE INDEX IF NOT EXISTS idx_scan_cache_expires_at ON scan_cache (expires_at)`
    ],
  },
  {
    version: '0023_pgvector_knowledge_chunks',
    description: 'Enable pgvector extension and create knowledge_chunks table',
    up: [
      // pgvector must be installed at the DB level; safe to run on Neon
      `CREATE EXTENSION IF NOT EXISTS vector`,
      `CREATE TABLE IF NOT EXISTS knowledge_chunks (
        id          BIGSERIAL PRIMARY KEY,
        source_file TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content     TEXT NOT NULL,
        embedding   vector(1536),
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (source_file, chunk_index)
      )`,
      // IVFFlat index — approximate nearest-neighbour search using cosine distance.
      // 'lists' value of 10 is appropriate for a corpus of a few hundred chunks.
      // Rebuild or VACUUM ANALYZE after bulk inserts to update the index.
      `CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding
         ON knowledge_chunks USING ivfflat (embedding vector_cosine_ops)
         WITH (lists = 10)`,
    ],
  },
  {
    version: '0024_insights_narrative_rule_triggered',
    description: 'Add narrative (TEXT) and rule_triggered (JSONB) columns to insights',
    up: [
      `ALTER TABLE insights ADD COLUMN IF NOT EXISTS narrative TEXT`,
      `ALTER TABLE insights ADD COLUMN IF NOT EXISTS rule_triggered JSONB`,
    ],
  },
]

// ── Runner ─────────────────────────────────────────────────────────────────────

/**
 * Ensures `schema_migrations` exists, then runs every pending migration in a
 * dedicated transaction. Already-applied migrations are skipped by version.
 *
 * Safe to call on every server start — it is idempotent by design.
 */
export async function runMigrations(): Promise<void> {
  // Bootstrap: create the tracking table if it doesn't exist yet.
  // This is the one DDL statement that lives outside a migration record.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  // Fetch already-applied versions in one query
  const { rows } = await pool.query<{ version: string }>(
    `SELECT version FROM schema_migrations ORDER BY version`
  )
  const applied = new Set(rows.map(r => r.version))

  const pending = MIGRATIONS.filter(m => !applied.has(m.version))

  if (pending.length === 0) {
    console.log('✅ Database schema is up to date')
    return
  }

  console.log(`⏳ Running ${pending.length} pending migration(s)…`)

  for (const migration of pending) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      for (const sql of migration.up) {
        await client.query(sql)
      }

      await client.query(
        `INSERT INTO schema_migrations (version) VALUES ($1)`,
        [migration.version]
      )

      await client.query('COMMIT')
      console.log(`  ✓ ${migration.version} — ${migration.description}`)
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {/* ignore secondary error */})
      console.error(`  ✗ ${migration.version} — ${migration.description}`)
      throw err   // propagate to abort server startup
    } finally {
      client.release()
    }
  }

  console.log('✅ Database migrations complete')
}
