import request from 'supertest'
import express from 'express'
import authRouter from '../routes/auth'
import { createSessionToken } from '../services/sessionToken'

// ── Mock the pg pool so auth tests never hit a real DB ──────────────────────
jest.mock('../db/pool', () => ({
  pool: {
    query: jest.fn()
  }
}))
import { pool } from '../db/pool'
const mockQuery = pool.query as jest.Mock

// Build a minimal Express app with only the auth router
const app = express()
app.use(express.json())
app.use('/api/auth', authRouter)

// ─── helpers ────────────────────────────────────────────────────────────────
const makeUser = (overrides = {}) => ({
  id: 'user-abc',
  email: 'farmer@test.com',
  password_hash: '$2b$10$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  created_at: new Date().toISOString(),
  ...overrides
})

describe('POST /api/auth/signup', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 400 when email is missing', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ password: 'password123' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/email/i)
  })

  it('returns 400 when password is shorter than 6 chars', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'a@b.com', password: '123' })
    expect(res.status).toBe(400)
  })

  it('returns 409 when email already exists', async () => {
    // findUserByEmail returns a user → duplicate
    mockQuery.mockResolvedValueOnce({ rows: [makeUser()] })
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'farmer@test.com', password: 'password123' })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already exists/i)
  })

  it('returns 200 with token and user on successful signup', async () => {
    // findUserByEmail → not found; createUser → new user
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [makeUser()] })

    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'new@farmer.com', password: 'password123' })
    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('token')
    expect(res.body).toHaveProperty('user')
    expect(res.body.user.id).toBe('user-abc')
    expect(res.body.user.email).toBe('farmer@test.com')
  })
})

describe('POST /api/auth/login', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 400 when email is missing', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ password: 'password123' })
    expect(res.status).toBe(400)
  })

  it('returns 401 when user does not exist', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unknown@farmer.com', password: 'password123' })
    expect(res.status).toBe(401)
  })

  it('returns 401 when password is wrong', async () => {
    // bcrypt hash of 'correct-password' — comparePassword will fail against 'wrong'
    const bcrypt = require('bcryptjs')
    const hash = await bcrypt.hash('correct-password', 10)
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ password_hash: hash })] })

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'farmer@test.com', password: 'wrong-password' })
    expect(res.status).toBe(401)
  })
})

describe('GET /api/auth/me', () => {
  it('returns 401 when no token is provided', async () => {
    const res = await request(app).get('/api/auth/me')
    expect(res.status).toBe(401)
  })

  it('returns 401 when token is invalid', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-token')
    expect(res.status).toBe(401)
  })

  it('returns 200 with user payload for a valid token', async () => {
    const token = createSessionToken({ id: 'user-abc', email: 'farmer@test.com' })
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.user.id).toBe('user-abc')
    expect(res.body.user.email).toBe('farmer@test.com')
  })
})
