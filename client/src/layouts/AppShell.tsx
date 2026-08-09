import { Outlet, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import BottomNav from '../components/BottomNav'
import PageLoader from '../components/ui/PageLoader'

/**
 * Layout wrapper for all authenticated pages.
 * Handles auth guard directly (layout routes receive no children prop —
 * they render nested routes via <Outlet>, so ProtectedRoute cannot wrap them).
 */
export default function AppShell() {
  const { user, loading } = useAuth()

  if (loading) {
    return <PageLoader />
  }

  if (!user) {
    return <Navigate to="/" state={{ authRequired: true }} replace />
  }

  return (
    <>
      {/* pb-28 gives enough clearance for the floating glass nav pill */}
      <div className="pb-28">
        <Outlet />
      </div>
      <BottomNav />
    </>
  )
}
