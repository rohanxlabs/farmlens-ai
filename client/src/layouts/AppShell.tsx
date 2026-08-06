import { Outlet, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'

/**
 * Layout wrapper for all authenticated pages.
 * Handles auth guard directly (layout routes receive no children prop —
 * they render nested routes via <Outlet>, so ProtectedRoute cannot wrap them).
 */
export default function AppShell() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">
          Loading…
        </p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/" state={{ authRequired: true }} replace />
  }

  return (
    <>
      <div className="pb-20">
        <Outlet />
      </div>
      <BottomNav />
    </>
  )
}
