import { hashPassword, comparePassword } from '../services/password'

describe('password service', () => {
  const plaintext = 'my-secret-password'
  let hashed: string

  beforeAll(async () => {
    hashed = await hashPassword(plaintext)
  })

  it('produces a bcrypt hash string (starts with $2b$)', () => {
    expect(hashed).toMatch(/^\$2b\$/)
  })

  it('returns true when comparing correct password', async () => {
    const result = await comparePassword(plaintext, hashed)
    expect(result).toBe(true)
  })

  it('returns false when comparing wrong password', async () => {
    const result = await comparePassword('wrong-password', hashed)
    expect(result).toBe(false)
  })

  it('produces different hashes for the same input (salted)', async () => {
    const hash2 = await hashPassword(plaintext)
    expect(hash2).not.toBe(hashed)
  })
})
