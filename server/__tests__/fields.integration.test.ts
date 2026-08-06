import request from 'supertest'
import express from 'express'
import fieldsRouter from '../routes/fields'
import { createSessionToken } from '../services/sessionToken'

// ── Mock the pg pool so field tests never hit a real DB ─────────────────────
jest.mock('../db/pool', () => ({
  pool: {
    query: jest.fn()
  }
}))
import { pool } from '../db/pool'
const mockQuery = pool.query as jest.Mock

// Build a minimal Express app with only the fields router
const app = express()
app.use(express.json())
app.use('/api/fields', fieldsRouter)

// ── Helpers ──────────────────────────────────────────────────────────────────
const USER_A_ID = 'aaaaaaaa-0000-0000-0000-000000000001'
const USER_B_ID = 'bbbbbbbb-0000-0000-0000-000000000002'
const FIELD_ID = 'ffffffff-0000-0000-0000-000000000099'

const tokenA = createSessionToken({ id: USER_A_ID, email: 'usera@test.com' })
const tokenB = createSessionToken({ id: USER_B_ID, email: 'userb@test.com' })

const makeField = (overrides = {}) => ({
  id: FIELD_ID,
  user_id: USER_A_ID,
  name: 'North Field',
  crop: 'Wheat',
  acreage: 42,
  created_at: new Date().toISOString(),
  ...overrides
})

// ── POST /api/fields ─────────────────────────────────────────────────────────
describe('POST /api/fields', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 401 when no auth token is provided', async () => {
    const res = await request(app)
      .post('/api/fields')
      .send({ name: 'North Field', crop: 'Wheat', acreage: 42 })
    expect(res.status).toBe(401)
  })

  it('returns 401 when an invalid auth token is provided', async () => {
    const res = await request(app)
      .post('/api/fields')
      .set('Authorization', 'Bearer not-a-valid-token')
      .send({ name: 'North Field', crop: 'Wheat', acreage: 42 })
    expect(res.status).toBe(401)
  })

  it('returns 400 when name is missing', async () => {
    const res = await request(app)
      .post('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ crop: 'Wheat', acreage: 42 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/name/i)
  })

  it('returns 400 when crop is missing', async () => {
    const res = await request(app)
      .post('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'North Field', acreage: 42 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/crop/i)
  })

  it('returns 201 with the new field on success', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeField()] })

    const res = await request(app)
      .post('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'North Field', crop: 'Wheat', acreage: 42 })

    expect(res.status).toBe(201)
    expect(res.body.id).toBe(FIELD_ID)
    expect(res.body.name).toBe('North Field')
    expect(res.body.crop).toBe('Wheat')
    expect(res.body.user_id).toBe(USER_A_ID)
  })

  it('creates a field without acreage (nullable)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeField({ acreage: null })] })

    const res = await request(app)
      .post('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'South Field', crop: 'Corn' })

    expect(res.status).toBe(201)
    expect(res.body.acreage).toBeNull()
  })
})

// ── GET /api/fields ──────────────────────────────────────────────────────────
describe('GET /api/fields', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 401 when no auth token is provided', async () => {
    const res = await request(app).get('/api/fields')
    expect(res.status).toBe(401)
  })

  it('returns only the requesting user\'s fields', async () => {
    const userAFields = [
      makeField({ id: FIELD_ID, user_id: USER_A_ID }),
      makeField({ id: 'ffffffff-0000-0000-0000-000000000100', name: 'East Field', user_id: USER_A_ID })
    ]
    mockQuery.mockResolvedValueOnce({ rows: userAFields })

    const res = await request(app)
      .get('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)

    expect(res.status).toBe(200)
    expect(Array.isArray(res.body)).toBe(true)
    expect(res.body).toHaveLength(2)
    // Verify the query was called with user A's id (not user B's)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE user_id = $1'),
      [USER_A_ID]
    )
    res.body.forEach((f: any) => expect(f.user_id).toBe(USER_A_ID))
  })

  it('returns empty array when user has no fields', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })

    const res = await request(app)
      .get('/api/fields')
      .set('Authorization', `Bearer ${tokenA}`)

    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })
})

// ── DELETE /api/fields/:id ────────────────────────────────────────────────────
describe('DELETE /api/fields/:id', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 401 when no auth token is provided', async () => {
    const res = await request(app).delete(`/api/fields/${FIELD_ID}`)
    expect(res.status).toBe(401)
  })

  it('returns 200 when user successfully deletes their own field', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeField()] })

    const res = await request(app)
      .delete(`/api/fields/${FIELD_ID}`)
      .set('Authorization', `Bearer ${tokenA}`)

    expect(res.status).toBe(200)
    expect(res.body.message).toMatch(/deleted/i)
    // Verify ownership: query was called with (fieldId, userId) — user_id is in WHERE
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE id = $1 AND user_id = $2'),
      [FIELD_ID, USER_A_ID]
    )
  })

  it('returns 404 when field does not exist', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })

    const res = await request(app)
      .delete(`/api/fields/${FIELD_ID}`)
      .set('Authorization', `Bearer ${tokenA}`)

    expect(res.status).toBe(404)
  })

  it('returns 404 when user B tries to delete a field owned by user A', async () => {
    // deleteField uses WHERE id = $1 AND user_id = $2 — for user B, no rows match
    mockQuery.mockResolvedValueOnce({ rows: [] })

    const res = await request(app)
      .delete(`/api/fields/${FIELD_ID}`)
      .set('Authorization', `Bearer ${tokenB}`)

    expect(res.status).toBe(404)
    // Verify ownership check: query was called with user B's id, not user A's
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE id = $1 AND user_id = $2'),
      [FIELD_ID, USER_B_ID]
    )
  })
})
