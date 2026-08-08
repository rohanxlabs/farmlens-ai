import { createSessionToken, verifySessionToken, createRefreshToken, rotateRefreshToken, revokeAllRefreshTokens } from '../services/sessionToken'

// ── Pool mock ─────────────────────────────────────────────────────────────────
// rotateRefreshToken uses pool.connect() + a transaction client.
// createRefreshToken / revokeAllRefreshTokens use pool.query() directly.

const mockClientQuery = jest.fn()
const mockClientRelease = jest.fn()
const mockClient = {
  query: mockClientQuery,
  release: mockClientRelease,
}
const mockPoolQuery = jest.fn()
const mockPoolConnect = jest.fn().mockResolvedValue(mockClient)

jest.mock('../db/pool', () => ({
  pool: {
    query: (...args: any[]) => mockPoolQuery(...args),
    connect: (...args: any[]) => mockPoolConnect(...args),
  },
}))

// ── Access-token tests ─────────────────────────────────────────────────────────

describe('sessionToken service — access tokens', () => {
  const payload = { id: 'user-123', email: 'farmer@test.com' }

  it('creates a non-empty token string', () => {
    const token = createSessionToken(payload)
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(0)
  })

  it('token is a valid JWT (3 dot-separated parts)', () => {
    const token = createSessionToken(payload)
    const parts = token.split('.')
    expect(parts).toHaveLength(3)
  })

  it('verifies and returns the original payload', () => {
    const token = createSessionToken(payload)
    const decoded = verifySessionToken(token)
    expect(decoded.id).toBe(payload.id)
    expect(decoded.email).toBe(payload.email)
  })

  it('throws when verifying a tampered token', () => {
    const token = createSessionToken(payload)
    const tampered = token.slice(0, -5) + 'XXXXX'
    expect(() => verifySessionToken(tampered)).toThrow()
  })

  it('throws when verifying a token signed with a different secret', () => {
    const jwt = require('jsonwebtoken')
    const forged = jwt.sign(payload, 'wrong-secret')
    expect(() => verifySessionToken(forged)).toThrow()
  })
})

// ── Refresh-token tests ────────────────────────────────────────────────────────

describe('createRefreshToken', () => {
  beforeEach(() => jest.clearAllMocks())

  it('returns a hex string and calls pool.query INSERT', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] })

    const token = await createRefreshToken('user-abc')
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(20)
    expect(mockPoolQuery).toHaveBeenCalledTimes(1)
    expect(mockPoolQuery.mock.calls[0][0]).toMatch(/INSERT INTO refresh_tokens/)
  })
})

describe('rotateRefreshToken', () => {
  beforeEach(() => jest.clearAllMocks())

  it('runs DELETE + INSERT inside a transaction and returns userId + newRawToken', async () => {
    // BEGIN
    mockClientQuery.mockResolvedValueOnce({ rows: [] })
    // DELETE RETURNING user_id
    mockClientQuery.mockResolvedValueOnce({ rows: [{ user_id: 'user-xyz' }] })
    // INSERT (insertRefreshToken uses the transaction client)
    mockClientQuery.mockResolvedValueOnce({ rows: [] })
    // COMMIT
    mockClientQuery.mockResolvedValueOnce({ rows: [] })

    const result = await rotateRefreshToken('some-raw-token')

    expect(result.userId).toBe('user-xyz')
    expect(typeof result.newRawToken).toBe('string')
    expect(result.newRawToken.length).toBeGreaterThan(20)

    // Verify transaction lifecycle
    const calls = mockClientQuery.mock.calls.map((c: any[]) => c[0])
    expect(calls[0]).toBe('BEGIN')
    expect(calls[1]).toMatch(/DELETE FROM refresh_tokens/)
    expect(calls[2]).toMatch(/INSERT INTO refresh_tokens/)
    expect(calls[3]).toBe('COMMIT')

    expect(mockClientRelease).toHaveBeenCalledTimes(1)
  })

  it('rolls back and throws when the token is invalid/expired', async () => {
    // BEGIN
    mockClientQuery.mockResolvedValueOnce({ rows: [] })
    // DELETE returns empty (token not found / expired)
    mockClientQuery.mockResolvedValueOnce({ rows: [] })
    // ROLLBACK
    mockClientQuery.mockResolvedValueOnce({ rows: [] })

    await expect(rotateRefreshToken('invalid-token')).rejects.toThrow(
      'Invalid or expired refresh token'
    )

    const calls = mockClientQuery.mock.calls.map((c: any[]) => c[0])
    expect(calls[0]).toBe('BEGIN')
    expect(calls[1]).toMatch(/DELETE FROM refresh_tokens/)
    expect(calls[2]).toBe('ROLLBACK')

    expect(mockClientRelease).toHaveBeenCalledTimes(1)
  })

  it('releases the connection even when the INSERT throws', async () => {
    // BEGIN
    mockClientQuery.mockResolvedValueOnce({ rows: [] })
    // DELETE — finds the token
    mockClientQuery.mockResolvedValueOnce({ rows: [{ user_id: 'user-xyz' }] })
    // INSERT throws
    mockClientQuery.mockRejectedValueOnce(new Error('DB write failure'))
    // ROLLBACK (from catch block)
    mockClientQuery.mockResolvedValueOnce({ rows: [] })

    await expect(rotateRefreshToken('raw-token')).rejects.toThrow('DB write failure')
    expect(mockClientRelease).toHaveBeenCalledTimes(1)
  })
})

describe('revokeAllRefreshTokens', () => {
  beforeEach(() => jest.clearAllMocks())

  it('calls pool.query DELETE with the userId', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] })

    await revokeAllRefreshTokens('user-abc')

    expect(mockPoolQuery).toHaveBeenCalledTimes(1)
    expect(mockPoolQuery.mock.calls[0][0]).toMatch(/DELETE FROM refresh_tokens/)
    expect(mockPoolQuery.mock.calls[0][1]).toEqual(['user-abc'])
  })
})
