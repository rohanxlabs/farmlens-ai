import type { Request, Response } from 'express';
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import cookie from 'cookie'
import { findUserByEmail, findUserById, createUser, markEmailVerified, updateUserPassword } from '../services/userRepository'
import { hashPassword, comparePassword } from '../services/password'
import {
  createSessionToken,
  createRefreshToken,
  rotateRefreshToken,
  revokeAllRefreshTokens,
} from '../services/sessionToken'
import { isValidEmail } from '../services/validation'
import { isLockedOut, lockoutRemainingMs, recordFailure, resetFailures } from '../services/loginThrottle'
import { createAuthToken, consumeAuthToken } from '../services/authTokenStore'
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/emailService'
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth'
import logger from '../services/logger'

const router = Router()

// ── Auth endpoint rate limiters ─────────────────────────────────────────────
// Prevents signup floods, password-reset email bombs, and verification spam.

/** 10 signups per IP per hour */
const signupRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many signup attempts — please try again later.' },
})

/** 5 password-reset requests per IP per 15 minutes */
const forgotPasswordRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reset requests — please try again later.' },
})

/** 5 resend-verification requests per IP per 15 minutes */
const resendVerificationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification requests — please try again later.' },
})

// ── Cookie helpers ──────────────────────────────────────────────────────────

const REFRESH_COOKIE = 'farmlens_refresh'

function setRefreshCookie(res: Response, rawToken: string): void {
  // httpOnly prevents JS access; SameSite=Strict prevents CSRF
  res.setHeader(
    'Set-Cookie',
    cookie.serialize(REFRESH_COOKIE, rawToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/auth',
      maxAge: 30 * 24 * 60 * 60, // 30 days in seconds
    })
  )
}

function clearRefreshCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    cookie.serialize(REFRESH_COOKIE, '', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/auth',
      maxAge: 0,
    })
  )
}

function getRefreshCookie(req: Request): string | undefined {
  const cookies = cookie.parse(req.headers.cookie || '')
  return cookies[REFRESH_COOKIE]
}

// ── POST /api/auth/signup ───────────────────────────────────────────────────

router.post('/signup', signupRateLimit, async (req, res) => {
  try {
    const { email, password } = req.body

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required' })
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be 8–128 characters' })
    }

    const existing = await findUserByEmail(email)
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' })
    }

    const passwordHash = await hashPassword(password)
    const user = await createUser(email.trim().toLowerCase(), passwordHash)

    // Issue a short-lived access token + long-lived refresh token
    const accessToken = createSessionToken({ id: user.id, email: user.email })
    const rawRefresh  = await createRefreshToken(user.id)
    setRefreshCookie(res, rawRefresh)

    // Fire-and-forget email verification (don't block signup response)
    createAuthToken(user.id, 'email_verification')
      .then(token => sendVerificationEmail(user.email, token))
      .catch(err => logger.error({ err }, 'Failed to send verification email'))

    res.json({
      accessToken,
      user: { id: user.id, email: user.email, emailVerified: false },
    })
  } catch (err) {
    logger.error({ err }, 'Signup error')
    res.status(500).json({ error: 'Signup failed' })
  }
})

// ── POST /api/auth/login ───────────────────────────────────────────────────

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required' })
    }
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Password is required' })
    }

    const normalised = email.trim().toLowerCase()

    // Brute-force lockout check
    if (await isLockedOut(normalised)) {
      const remaining = Math.ceil((await lockoutRemainingMs(normalised)) / 60_000)
      return res.status(429).json({
        error: `Account temporarily locked — too many failed attempts. Try again in ${remaining} minute${remaining !== 1 ? 's' : ''}.`,
      })
    }

    const user = await findUserByEmail(normalised)
    if (!user) {
      await recordFailure(normalised)
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    const valid = await comparePassword(password, user.password_hash)
    if (!valid) {
      await recordFailure(normalised)
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    await resetFailures(normalised)

    const accessToken = createSessionToken({ id: user.id, email: user.email })
    const rawRefresh  = await createRefreshToken(user.id)
    setRefreshCookie(res, rawRefresh)

    res.json({
      accessToken,
      user: { id: user.id, email: user.email, emailVerified: user.email_verified },
    })
  } catch (err) {
    logger.error({ err }, 'Login error')
    res.status(500).json({ error: 'Login failed' })
  }
})

// ── POST /api/auth/refresh ─────────────────────────────────────────────────
// Exchange a valid refresh token cookie for a new access token + rotated refresh token.

router.post('/refresh', async (req, res) => {
  const rawToken = getRefreshCookie(req)
  if (!rawToken) {
    return res.status(401).json({ error: 'No refresh token' })
  }

  try {
    const { userId, newRawToken } = await rotateRefreshToken(rawToken)
    const user = await findUserById(userId)
    if (!user) {
      clearRefreshCookie(res)
      return res.status(401).json({ error: 'User not found' })
    }

    const accessToken = createSessionToken({ id: user.id, email: user.email })
    setRefreshCookie(res, newRawToken)

    res.json({
      accessToken,
      user: { id: user.id, email: user.email, emailVerified: user.email_verified },
    })
  } catch {
    clearRefreshCookie(res)
    return res.status(401).json({ error: 'Invalid or expired refresh token' })
  }
})

// ── POST /api/auth/logout ──────────────────────────────────────────────────

router.post('/logout', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await revokeAllRefreshTokens(req.user!.id)
  } catch (err) {
    logger.error({ err }, 'Logout revoke error')
  }
  clearRefreshCookie(res)
  res.json({ message: 'Logged out' })
})

// ── GET /api/auth/me ───────────────────────────────────────────────────────

router.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const full = await findUserById(req.user!.id)
    if (!full) return res.status(404).json({ error: 'User not found' })
    res.json({
      user: {
        id: full.id,
        email: full.email,
        created_at: full.created_at,
        emailVerified: full.email_verified,
      },
    })
  } catch {
    res.json({ user: req.user })
  }
})

// ── GET /api/auth/verify-email?token=… ────────────────────────────────────
// Linked from the verification email. Marks the account as verified and
// redirects to the dashboard.

router.get('/verify-email', async (req, res) => {
  const rawToken = typeof req.query.token === 'string' ? req.query.token : ''

  if (!rawToken) {
    return res.status(400).json({ error: 'Verification token is required' })
  }

  try {
    const userId = await consumeAuthToken(rawToken, 'email_verification')
    if (!userId) {
      return res.status(400).json({ error: 'Verification link is invalid or has expired' })
    }

    await markEmailVerified(userId)

    // Redirect to dashboard with a success flag so the UI can show a toast
    const appUrl = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '')
    return res.redirect(`${appUrl}/dashboard?emailVerified=1`)
  } catch (err) {
    logger.error({ err }, 'Email verification error')
    res.status(500).json({ error: 'Verification failed' })
  }
})

// ── POST /api/auth/resend-verification ────────────────────────────────────
// Resend the verification email for an authenticated user who hasn't verified yet.

router.post('/resend-verification', requireAuth, resendVerificationRateLimit, async (req: AuthedRequest, res) => {
  try {
    const user = await findUserById(req.user!.id)
    if (!user) return res.status(404).json({ error: 'User not found' })

    if (user.email_verified) {
      return res.status(400).json({ error: 'Email is already verified' })
    }

    const token = await createAuthToken(user.id, 'email_verification')
    await sendVerificationEmail(user.email, token)

    res.json({ message: 'Verification email sent' })
  } catch (err) {
    logger.error({ err }, 'Resend verification error')
    res.status(500).json({ error: 'Failed to send verification email' })
  }
})

// ── POST /api/auth/forgot-password ────────────────────────────────────────
// Accepts an email address and sends a reset link. Always returns 200 to
// prevent email enumeration (attacker can't tell if an address exists).

router.post('/forgot-password', forgotPasswordRateLimit, async (req, res) => {
  const { email } = req.body

  // Validate format but always return the same success response
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'A valid email address is required' })
  }

  try {
    const user = await findUserByEmail(email.trim().toLowerCase())
    if (user) {
      const token = await createAuthToken(user.id, 'password_reset')
      await sendPasswordResetEmail(user.email, token)
    }
    // Consistent response regardless of whether the email exists
    res.json({ message: 'If an account with that email exists, a reset link has been sent.' })
  } catch (err) {
    logger.error({ err }, 'Forgot password error')
    res.status(500).json({ error: 'Failed to process reset request' })
  }
})

// ── POST /api/auth/reset-password ─────────────────────────────────────────
// Accepts the reset token (from the email link) + the new password.

router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body

  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Reset token is required' })
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'New password must be 8–128 characters' })
  }

  try {
    const userId = await consumeAuthToken(token.trim(), 'password_reset')
    if (!userId) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired' })
    }

    const newHash = await hashPassword(password)
    await updateUserPassword(userId, newHash)

    // Invalidate all active sessions after password change
    await revokeAllRefreshTokens(userId)
    clearRefreshCookie(res)

    res.json({ message: 'Password updated. Please log in with your new password.' })
  } catch (err) {
    logger.error({ err }, 'Reset password error')
    res.status(500).json({ error: 'Failed to reset password' })
  }
})

export default router
