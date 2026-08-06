import { pool } from './db/pool'

export async function initDB() {
  // ── Step 1: ensure users table exists ──────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  // ── Step 1b: add email_verified column to users if missing ─────────────────
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'users' AND column_name = 'email_verified'
      ) THEN
        ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;
      END IF;
    END
    $$
  `)

  // ── Step 2: ensure scans table exists (without FK — safe for fresh DBs) ────
  await pool.query(`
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
  `)

  // ── Step 3: add user_id column if missing (nullable — for existing rows) ───
  // Use uuid type to match users.id; cast existing varchar column if needed.
  await pool.query(`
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
        -- Cast varchar → uuid (only safe when all existing rows have user_id IS NULL)
        DELETE FROM scans WHERE user_id IS NOT NULL AND user_id::text NOT IN (SELECT id::text FROM users);
        ALTER TABLE scans ALTER COLUMN user_id TYPE UUID USING user_id::uuid;
      END IF;
    END
    $$
  `)

  // ── Step 4: purge anonymous scans so FK constraint can be applied ────────────
  await pool.query(`DELETE FROM scans WHERE user_id IS NULL`)

  // ── Step 5: add FK constraint if it doesn't already exist ──────────────────
  await pool.query(`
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
  `)

  // ── Step 6: enforce NOT NULL on user_id ────────────────────────────────────
  await pool.query(`ALTER TABLE scans ALTER COLUMN user_id SET NOT NULL`)

  // ── Step 7: ensure fields table exists ────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS fields (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      crop TEXT NOT NULL,
      acreage NUMERIC,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  // ── Step 8: add field_id column to scans if missing (nullable) ────────────
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'scans' AND column_name = 'field_id'
      ) THEN
        ALTER TABLE scans ADD COLUMN field_id UUID;
      END IF;
    END
    $$
  `)

  // ── Step 9: add FK constraint scans.field_id → fields.id if not exists ────
  await pool.query(`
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
  `)

  // ── Step 10: add health_score column to fields if missing ─────────────────
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'fields' AND column_name = 'health_score'
      ) THEN
        ALTER TABLE fields ADD COLUMN health_score NUMERIC DEFAULT 80;
      END IF;
    END
    $$
  `)

  // ── Step 11: add previous_health_score column to fields if missing ────────
  // Stored alongside health_score so the insight engine can detect drops
  // without needing to query historical snapshots.
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'fields' AND column_name = 'previous_health_score'
      ) THEN
        ALTER TABLE fields ADD COLUMN previous_health_score NUMERIC;
      END IF;
    END
    $$
  `)

  // ── Step 12: ensure insights table exists ─────────────────────────────────
  await pool.query(`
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
  `)

  // ── Step 13: ensure user_settings table exists ────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_settings (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      disease_alerts BOOLEAN DEFAULT true,
      weather_warnings BOOLEAN DEFAULT true,
      irrigation_reminders BOOLEAN DEFAULT false,
      units TEXT DEFAULT 'metric',
      language TEXT DEFAULT 'en'
    )
  `)

  // ── Step 14: ensure ai_calls table exists ─────────────────────────────────
  await pool.query(`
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
  `)

  // ── Step 15: ensure refresh_tokens table exists ────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  // ── Step 16: ensure auth_tokens table exists (email verification + reset) ──
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)

  // ── Step 17: index for fast refresh token lookups ──────────────────────────
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash
    ON refresh_tokens (token_hash)
  `)

  // ── Step 18: index for fast auth token lookups ─────────────────────────────
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_auth_tokens_token_hash
    ON auth_tokens (token_hash)
  `)

  // ── Step 19: performance indexes on frequently queried foreign keys ─────────
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_scans_user_id_created
    ON scans (user_id, created_at DESC)
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_scans_field_id_created
    ON scans (field_id, created_at DESC)
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_insights_user_id_created
    ON insights (user_id, created_at DESC)
  `)

  console.log('✅ Database initialized')
}

export async function saveScan(
  userId: string,
  result: {
    disease: string
    confidence: number
    severity: string
    affectedArea: string
    treatment: {
      pesticide: string
      dosage: string
      schedule: string
    }
    description: string
  },
  fieldId?: string
) {
  const { rows } = await pool.query(
    `INSERT INTO scans (
      user_id, disease, confidence, severity, affected_area,
      pesticide, dosage, schedule, description, field_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING *`,
    [
      userId,
      result.disease,
      result.confidence,
      result.severity,
      result.affectedArea,
      result.treatment.pesticide,
      result.treatment.dosage,
      result.treatment.schedule,
      result.description,
      fieldId ?? null
    ]
  )
  return rows[0]
}

export async function getScans(
  userId: string,
  { fieldId, limit }: { fieldId?: string; limit?: number } = {}
) {
  const effectiveLimit = limit ?? 10
  if (fieldId) {
    const { rows } = await pool.query(
      `SELECT * FROM scans
       WHERE user_id = $1 AND field_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [userId, fieldId, effectiveLimit]
    )
    return rows
  }
  const { rows } = await pool.query(
    `SELECT * FROM scans
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, effectiveLimit]
  )
  return rows
}
