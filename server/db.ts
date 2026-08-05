import { neon } from '@neondatabase/serverless'
import dotenv from 'dotenv'
dotenv.config()

const sql = neon(process.env.DATABASE_URL!)

export async function initDB() {
  // users must exist before scans (FK dependency)
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(255) PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS scans (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id),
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
  `
  // Migration: add user_id to existing scans table if the column is missing
  await sql`
    ALTER TABLE scans ADD COLUMN IF NOT EXISTS user_id VARCHAR(255) REFERENCES users(id)
  `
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
  const saved = await sql`
    INSERT INTO scans (
      user_id,
      disease,
      confidence,
      severity,
      affected_area,
      pesticide,
      dosage,
      schedule,
      description
    ) VALUES (
      ${userId},
      ${result.disease},
      ${result.confidence},
      ${result.severity},
      ${result.affectedArea},
      ${result.treatment.pesticide},
      ${result.treatment.dosage},
      ${result.treatment.schedule},
      ${result.description}
    )
    RETURNING *
  `
  return saved[0]
}

export async function getScans(userId: string) {
  const scans = await sql`
    SELECT * FROM scans
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT 10
  `
  return scans
}

export default sql