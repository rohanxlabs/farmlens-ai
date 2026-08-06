import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

/** Full-screen loading splash shown while the auth state is being resolved. */
function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-paper flex items-center justify-center">
      <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">
        Loading…
      </p>
    </div>
  )
}

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <AuthLoadingScreen />
  if (!user) return <Navigate to="/" state={{ authRequired: true }} replace />
  return <>{children}</>
}
