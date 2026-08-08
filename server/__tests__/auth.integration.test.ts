import request from 'supertest'
import express from 'express'
import authRouter from '../routes/auth'
import { createSessionToken } from '../services/sessionToken'

// ── Mock the pg pool so auth tests never hit a real DB ──────────────────────
// pool.connect is needed by createAuthToken (transactional token creation).
// We return a fake client that mirrors the real PoolClient interface used in tests.
const mockClientQuery = jest.fn()
const mockClientRelease = jest.fn()
const mockClient = {
  query: mockClientQuery,
  release: mockClientRelease,
}

jest.mock('../db/pool', () => ({
  pool: {
    query:   jest.fn(),
    connect: jest.fn(),
  }
}))
import { pool } from '../db/pool'
const mockQuery   = pool.query   as jest.Mock
const mockConnect = pool.connect as jest.Mock

// Build a minimal Express app with only the auth router
const app = express()
app.use(express.json())
app.use('/api/auth', authRouter)

// ─── helpers ────────────────────────────────────────────────────────────────
const makeUser = (overrides = {}) => ({
  id: 'user-abc',
  email: 'farmer@test.com',
  password_hash: '$2b$10$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  email_verified: false,
  created_at: new Date().toISOString(),
  ...overrides
})

// createAuthToken now uses pool.connect() + a transaction client.
// This helper stubs that transaction sequence on mockClient.
function setupCreateAuthTokenMocks() {
  mockConnect.mockResolvedValueOnce(mockClient)
  mockClientQuery
    .mockResolvedValueOnce({ rows: [] }) // BEGIN
    .mockResolvedValueOnce({ rows: [] }) // DELETE old token
    .mockResolvedValueOnce({ rows: [] }) // INSERT new token
    .mockResolvedValueOnce({ rows: [] }) // COMMIT
}

// Signup creates: findUserByEmail, createUser, createRefreshToken (pool.query),
// createAuthToken (transactional via pool.connect → BEGIN/DELETE/INSERT/COMMIT)
function setupSignupMocks(existing: object | null = null) {
  mockQuery
    .mockResolvedValueOnce({ rows: existing ? [existing] : [] }) // findUserByEmail
    .mockResolvedValueOnce({ rows: [makeUser()] })               // createUser INSERT
    .mockResolvedValueOnce({ rows: [] })                         // createRefreshToken INSERT
  setupCreateAuthTokenMocks()                                    // createAuthToken (fire-and-forget)
}

// Login now calls isLockedOut (SELECT from login_attempts) before any user lookup.
// These helpers wire the expected mock sequence for the common login paths.

function setupLoginNotLockedMocks() {
  // isLockedOut SELECT → no row = not locked
  mockQuery.mockResolvedValueOnce({ rows: [] })
}

describe('POST /api/auth/signup', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    mockConnect.mockReset()
    mockClientQuery.mockReset()
    mockClientRelease.mockReset()
  })

  it('returns 400 when email is missing', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ password: 'password123' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/email/i)
  })

  it('returns 400 when email is not a valid address', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'not-an-email', password: 'password123' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/email/i)
  })

  it('returns 400 when password is shorter than 8 chars', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'a@b.com', password: 'short' })
    expect(res.status).toBe(400)
  })

  it('returns 409 when email already exists', async () => {
    setupSignupMocks(makeUser())
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'farmer@test.com', password: 'password123' })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/already exists/i)
  })

  it('returns 200 with accessToken and user on successful signup', async () => {
    setupSignupMocks()

    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'new@farmer.com', password: 'password123' })
    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('accessToken')
    expect(res.body).toHaveProperty('user')
    expect(res.body.user.id).toBe('user-abc')
    expect(res.body.user.email).toBe('farmer@test.com')
    expect(res.body.user.emailVerified).toBe(false)
  })

  it('sets a Set-Cookie header with farmlens_refresh on successful signup', async () => {
    setupSignupMocks()

    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'new@farmer.com', password: 'password123' })
    expect(res.status).toBe(200)
    const cookies = res.headers['set-cookie'] as string[] | string
    const cookieStr = Array.isArray(cookies) ? cookies.join(';') : (cookies ?? '')
    expect(cookieStr).toMatch(/farmlens_refresh/)
    expect(cookieStr).toMatch(/HttpOnly/i)
  })
})

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    mockConnect.mockReset()
    mockClientQuery.mockReset()
  })

  it('returns 400 when email is missing', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ password: 'password123' })
    expect(res.status).toBe(400)
  })

  it('returns 400 when email is not a valid address', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'bad-email', password: 'password123' })
    expect(res.status).toBe(400)
  })

  it('returns 401 when user does not exist', async () => {
    setupLoginNotLockedMocks()                              // isLockedOut SELECT → not locked
    mockQuery.mockResolvedValueOnce({ rows: [] })           // findUserByEmail → not found
    mockQuery.mockResolvedValueOnce({ rows: [] })           // recordFailure UPSERT
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unknown@farmer.com', password: 'password123' })
    expect(res.status).toBe(401)
  })

  it('returns 401 when password is wrong', async () => {
    const bcrypt = require('bcryptjs')
    const hash = await bcrypt.hash('correct-password', 10)
    setupLoginNotLockedMocks()                                              // isLockedOut
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ password_hash: hash })] }) // findUserByEmail
    mockQuery.mockResolvedValueOnce({ rows: [] })                           // recordFailure UPSERT

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'farmer@test.com', password: 'wrong-password' })
    expect(res.status).toBe(401)
  })

  it('returns 429 when isLockedOut returns a future locked_until', async () => {
    const future = new Date(Date.now() + 15 * 60 * 1000)
    // isLockedOut SELECT → locked
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: future }] })
    // lockoutRemainingMs SELECT → same future date
    mockQuery.mockResolvedValueOnce({ rows: [{ locked_until: future }] })

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'locked@test.com', password: 'anypassword' })
    expect(res.status).toBe(429)
    expect(res.body.error).toMatch(/locked/i)
  })
})

describe('GET /api/auth/me', () => {
  beforeEach(() => mockQuery.mockReset())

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
    mockQuery.mockResolvedValueOnce({ rows: [makeUser()] })

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.user.id).toBe('user-abc')
    expect(res.body.user.email).toBe('farmer@test.com')
    expect(res.body.user).toHaveProperty('emailVerified')
  })
})

describe('POST /api/auth/forgot-password', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 400 when email is not a valid address', async () => {
    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'not-an-email' })
    expect(res.status).toBe(400)
  })

  it('always returns 200 regardless of whether email exists (prevents enumeration)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }) // findUserByEmail — not found
    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' })
    expect(res.status).toBe(200)
    expect(res.body.message).toMatch(/reset link/i)
  })
})

describe('POST /api/auth/reset-password', () => {
  beforeEach(() => mockQuery.mockReset())

  it('returns 400 when token is missing', async () => {
    const res = await request(app)
      .post('/api/auth/reset-password')
      .send({ password: 'newpassword' })
    expect(res.status).toBe(400)
  })

  it('returns 400 when password is too short', async () => {
    const res = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'sometoken', password: '123' })
    expect(res.status).toBe(400)
  })

  it('returns 400 when token is invalid or expired', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }) // consumeAuthToken DELETE returns no rows
    const res = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'invalid-token', password: 'newpassword123' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/invalid or has expired/i)
  })
})
