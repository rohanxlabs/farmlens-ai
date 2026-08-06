import type { ReactNode } from 'react';
import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { setAccessToken as setApiToken } from '../lib/api'

interface AuthUser {
  id: string
  email: string
  created_at?: string
  emailVerified?: boolean
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  accessToken: string | null
  signUpWithEmail: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  resendVerification: () => Promise<void>
  forgotPassword: (email: string) => Promise<void>
  resetPassword: (token: string, password: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Token storage:
 *   - Access token  → React state (in-memory only, never localStorage)
 *   - Refresh token → httpOnly cookie set/read by the server at /api/auth/*
 *
 * On mount we attempt a silent refresh (/api/auth/refresh) using the cookie.
 * If it succeeds we're logged in; if it fails the session has expired.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,        setUser]        = useState<AuthUser | null>(null)
  const [accessToken, setAccessTokenState] = useState<string | null>(null)
  const [loading,     setLoading]     = useState(true)

  // Keep the module-level api.ts store in sync with React state
  const setAccessToken = (token: string | null) => {
    setAccessTokenState(token)
    setApiToken(token)
  }

  // Interval handle for proactive token refresh (before 15-min expiry)
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  // ── Helpers ───────────────────────────────────────────────────────────────

  /** Calls /api/auth/refresh and updates state. Returns true on success. */
  const silentRefresh = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include', // send the httpOnly cookie
      })
      if (!res.ok) return false
      const data = await res.json()
      setAccessToken(data.accessToken)
      setUser(data.user)
      return true
    } catch {
      return false
    }
  }

  /** Schedules a silent refresh 1 minute before the 15-min access token expires. */
  const scheduleRefresh = () => {
    if (refreshTimer.current) clearInterval(refreshTimer.current)
    // Access tokens expire in 15 minutes; refresh 1 minute early
    refreshTimer.current = setInterval(async () => {
      const ok = await silentRefresh()
      if (!ok) {
        // Refresh token expired — log out
        setUser(null)
        setAccessToken(null)
        if (refreshTimer.current) clearInterval(refreshTimer.current)
      }
    }, 14 * 60 * 1000)
  }

  // ── On mount: attempt silent refresh ─────────────────────────────────────

  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(res => {
        if (!res.ok) throw new Error('no session')
        return res.json()
      })
      .then(data => {
        setAccessToken(data.accessToken)
        setUser(data.user)
        scheduleRefresh()
      })
      .catch(() => {/* no stored session — stay logged out */})
      .finally(() => {
        clearTimeout(timeout)
        setLoading(false)
      })

    return () => {
      controller.abort()
      if (refreshTimer.current) clearInterval(refreshTimer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Auth actions ──────────────────────────────────────────────────────────

  const signUpWithEmail = async (email: string, password: string) => {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })

    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Signup failed')

    setAccessToken(data.accessToken)
    setUser(data.user)
    scheduleRefresh()
    return { needsConfirmation: !data.user.emailVerified }
  }

  const signInWithEmail = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })

    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Login failed')

    setAccessToken(data.accessToken)
    setUser(data.user)
    scheduleRefresh()
  }

  const signOut = async () => {
    if (refreshTimer.current) clearInterval(refreshTimer.current)
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      })
    } catch {/* best-effort */}
    setUser(null)
    setAccessToken(null)
  }

  const resendVerification = async () => {
    if (!accessToken) throw new Error('Not authenticated')
    const res = await fetch('/api/auth/resend-verification', {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Failed to resend verification')
  }

  const forgotPassword = async (email: string) => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Request failed')
  }

  const resetPassword = async (token: string, password: string) => {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Reset failed')
  }

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      accessToken,
      signUpWithEmail,
      signInWithEmail,
      signOut,
      resendVerification,
      forgotPassword,
      resetPassword,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
