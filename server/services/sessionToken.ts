import jwt from 'jsonwebtoken'

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable is required in production')
    }
    console.warn('⚠️  JWT_SECRET not set — using insecure dev fallback. Set JWT_SECRET in .env')
    return 'dev-secret-insecure-do-not-use-in-production'
  }
  return secret
}

const JWT_SECRET = getJwtSecret()
const EXPIRES_IN = '7d'

export interface SessionPayload {
  id: string
  email: string
}

export function createSessionToken(user: SessionPayload): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: EXPIRES_IN })
}

export function verifySessionToken(token: string): SessionPayload {
  return jwt.verify(token, JWT_SECRET) as SessionPayload
}
