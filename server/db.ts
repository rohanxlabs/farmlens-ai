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
  }
) {
  const { rows } = await pool.query(
    `INSERT INTO scans (
      user_id, disease, confidence, severity, affected_area,
      pesticide, dosage, schedule, description
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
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
      result.description
    ]
  )
  return rows[0]
}

export async function getScans(userId: string) {
  const { rows } = await pool.query(
    `SELECT * FROM scans
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 10`,
    [userId]
  )
  return rows
}
