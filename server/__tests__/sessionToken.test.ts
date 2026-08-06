import { createSessionToken, verifySessionToken } from '../services/sessionToken'

describe('sessionToken service', () => {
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
    // Manually forge a token with wrong secret
    const jwt = require('jsonwebtoken')
    const forged = jwt.sign(payload, 'wrong-secret')
    expect(() => verifySessionToken(forged)).toThrow()
  })
})
