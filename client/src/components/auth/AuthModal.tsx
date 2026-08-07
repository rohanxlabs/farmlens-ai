import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'

interface AuthModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
}

type View = 'login' | 'signup' | 'forgot' | 'forgot_sent' | 'verify_notice'

export default function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [view,     setView]     = useState<View>('login')
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState<string | null>(null)
  const [loading,  setLoading]  = useState(false)

  const { signInWithEmail, signUpWithEmail, forgotPassword, resendVerification } = useAuth()

  if (!isOpen) return null

  const reset = (v: View) => { setView(v); setError(null) }

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      if (view === 'signup') {
        const { needsConfirmation } = await signUpWithEmail(email, password)
        if (needsConfirmation) { setView('verify_notice'); return }
      } else {
        await signInWithEmail(email, password)
      }
      onClose()
      if (onSuccess) onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await forgotPassword(email)
      setView('forgot_sent')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    setLoading(true)
    try {
      await resendVerification()
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center"
      style={{ background: 'rgba(44,42,31,.55)', backdropFilter: 'blur(6px)' }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full sm:max-w-sm bg-paper rounded-t-[32px] sm:rounded-[28px] overflow-hidden"
        style={{ boxShadow: '0 -20px 60px rgba(0,0,0,.25)' }}
      >
        {/* Close button — top-right corner */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          style={{ background: 'rgba(0,0,0,.25)' }}
        >
          ✕
        </button>

        {/* Green gradient hero strip */}
        <div
          className="h-40 flex items-end justify-center pb-5"
          style={{
            background: 'linear-gradient(180deg, rgba(46,62,40,0) 30%, #F1EDE3 100%), radial-gradient(ellipse at 40% 30%, #6B8A4F, #2E3E28 70%)',
          }}
        >
          <div className="w-12 h-12 rounded-2xl bg-moss flex items-center justify-center shadow-lg">
            <span className="font-display text-xl font-semibold text-paper-card">F</span>
          </div>
        </div>

        <div className="px-7 pb-8 pt-1 text-center">
          <h2 className="font-display text-[22px] font-semibold text-ink mb-1">FarmLens AI</h2>

          {/* ── Login / Signup ─────────────────────────────────────────── */}
          {(view === 'login' || view === 'signup') && (
            <>
              <p className="font-sans text-[12.5px] text-ink-soft mb-6">
                {view === 'signup' ? 'Create your account to get started' : "Know your crop's health before it shows"}
              </p>

              {error && (
                <div className="bg-rust-soft border border-line rounded-xl px-4 py-2.5 mb-4 text-left">
                  <p className="font-sans text-sm text-rust">{error}</p>
                </div>
              )}

              <form onSubmit={handleAuth} className="space-y-2.5 text-left">
                <input
                  type="email"
                  placeholder="your@email.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
                />
                <input
                  type="password"
                  placeholder="Password (6+ characters)"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl mt-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
                >
                  {loading ? 'Please wait…' : view === 'signup' ? 'Create account' : 'Log in'}
                </button>
              </form>

              {view === 'login' && (
                <button
                  type="button"
                  onClick={() => reset('forgot')}
                  className="font-sans text-[11.5px] text-ink-soft mt-3 focus-visible:outline-none"
                >
                  Forgot your password?
                </button>
              )}

              <p className="font-mono text-[10px] text-ink-soft my-4">— or —</p>
              <p className="font-sans text-[11.5px] text-ink-soft mt-2">
                {view === 'signup' ? 'Already have an account? ' : 'New here? '}
                <button
                  type="button"
                  onClick={() => reset(view === 'signup' ? 'login' : 'signup')}
                  className="font-semibold text-moss focus-visible:outline-none"
                >
                  {view === 'signup' ? 'Log in' : 'Create an account'}
                </button>
              </p>
            </>
          )}

          {/* ── Forgot password ────────────────────────────────────────── */}
          {view === 'forgot' && (
            <>
              <p className="font-sans text-[12.5px] text-ink-soft mb-6">
                Enter your email and we'll send a reset link.
              </p>

              {error && (
                <div className="bg-rust-soft border border-line rounded-xl px-4 py-2.5 mb-4 text-left">
                  <p className="font-sans text-sm text-rust">{error}</p>
                </div>
              )}

              <form onSubmit={handleForgot} className="space-y-2.5 text-left">
                <input
                  type="email"
                  placeholder="your@email.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl mt-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
                >
                  {loading ? 'Sending…' : 'Send reset link'}
                </button>
              </form>

              <button
                type="button"
                onClick={() => reset('login')}
                className="font-sans text-[11.5px] text-ink-soft mt-4 focus-visible:outline-none"
              >
                ← Back to log in
              </button>
            </>
          )}

          {/* ── Reset link sent ───────────────────────────────────────── */}
          {view === 'forgot_sent' && (
            <>
              <p className="font-sans text-[12.5px] text-ink-soft mb-6">
                If an account with <strong>{email}</strong> exists, a reset link has been sent. Check your inbox.
              </p>
              <button
                type="button"
                onClick={() => reset('login')}
                className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
              >
                Back to log in
              </button>
            </>
          )}

          {/* ── Email verification notice ─────────────────────────────── */}
          {view === 'verify_notice' && (
            <>
              <p className="font-sans text-[12.5px] text-ink-soft mb-6">
                A verification link has been sent to <strong>{email}</strong>. Check your inbox and click the link to verify your account.
              </p>

              {error && (
                <div className="bg-rust-soft border border-line rounded-xl px-4 py-2.5 mb-4 text-left">
                  <p className="font-sans text-sm text-rust">{error}</p>
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleResend}
                className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
              >
                {loading ? 'Sending…' : 'Resend verification email'}
              </button>

              <button
                type="button"
                onClick={() => { onClose(); if (onSuccess) onSuccess() }}
                className="font-sans text-[11.5px] text-ink-soft mt-4 focus-visible:outline-none"
              >
                Continue to app →
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
