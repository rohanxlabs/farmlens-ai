import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

/**
 * /reset-password?token=…
 *
 * Shown when the user clicks the reset link from their email.
 * Accepts the new password and POSTs to /api/auth/reset-password.
 */
export default function ResetPassword() {
  const [searchParams]  = useSearchParams()
  const navigate        = useNavigate()
  const { resetPassword } = useAuth()

  const token = searchParams.get('token') ?? ''

  const [password,  setPassword]  = useState('')
  const [password2, setPassword2] = useState('')
  // Derive the initial error synchronously — no need for useEffect + setState
  const [error, setError] = useState<string | null>(
    token ? null : 'Invalid reset link — no token found.'
  )
  const [success,   setSuccess]   = useState(false)
  const [loading,   setLoading]   = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }
    if (password !== password2) {
      setError('Passwords do not match')
      return
    }

    setLoading(true)
    try {
      await resetPassword(token, password)
      setSuccess(true)
      setTimeout(() => navigate('/', { replace: true }), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-paper flex flex-col items-center justify-center px-5">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="w-12 h-12 rounded-2xl bg-moss flex items-center justify-center shadow-lg mx-auto mb-6">
          <span className="font-display text-xl font-semibold text-paper-card">F</span>
        </div>

        <h1 className="font-display text-[22px] font-semibold text-ink text-center mb-1">
          Choose a new password
        </h1>
        <p className="font-sans text-[12.5px] text-ink-soft text-center mb-6">
          Enter a new password for your FarmLens account.
        </p>

        {success ? (
          <div className="bg-paper-card border border-line rounded-2xl px-5 py-4 text-center">
            <p className="font-sans text-sm text-moss font-semibold mb-1">Password updated!</p>
            <p className="font-sans text-[12px] text-ink-soft">Redirecting you to log in…</p>
          </div>
        ) : (
          <>
            {error && (
              <div className="bg-rust-soft border border-line rounded-xl px-4 py-2.5 mb-4">
                <p className="font-sans text-sm text-rust">{error}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-2.5">
              <input
                type="password"
                placeholder="New password (6+ characters)"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                disabled={!token}
                className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss disabled:opacity-50"
              />
              <input
                type="password"
                placeholder="Confirm new password"
                value={password2}
                onChange={e => setPassword2(e.target.value)}
                required
                disabled={!token}
                className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={loading || !token}
                className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl mt-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
              >
                {loading ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
