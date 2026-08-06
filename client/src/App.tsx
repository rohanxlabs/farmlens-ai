import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { AuthProvider } from './context/AuthContext'
import AppShell from './layouts/AppShell'
import Landing from './pages/Landing'
import ProtectedRoute from './components/auth/ProtectedRoute'
import PageLoader from './components/ui/PageLoader'
import InstallPWA from './components/InstallPWA'

// ── Lazy-loaded pages ────────────────────────────────────────────────────────
const ResetPassword  = lazy(() => import('./pages/ResetPassword'))
const Home           = lazy(() => import('./pages/Home'))
const FieldSetup     = lazy(() => import('./pages/FieldSetup'))
const Dashboard      = lazy(() => import('./pages/Dashboard'))
const FieldDetail    = lazy(() => import('./pages/FieldDetail'))
const ScanHistoryPage= lazy(() => import('./pages/ScanHistoryPage'))
const FarmMap        = lazy(() => import('./pages/FarmMap'))
const InsightsFeed   = lazy(() => import('./pages/InsightsFeed'))
const WeatherDetail  = lazy(() => import('./pages/WeatherDetail'))
const Profile        = lazy(() => import('./pages/Profile'))

// Only bundled in development builds
const UIPreview = import.meta.env.DEV
  ? lazy(() => import('./pages/UIPreview'))
  : null

function NotFound() {
  return (
    <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4 px-5">
      <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">404</p>
      <h1 className="font-display text-3xl font-semibold text-ink">Page not found</h1>
      <a href="/" className="font-sans text-sm text-moss border border-moss rounded-xl px-5 py-2">
        ← Back to home
      </a>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <InstallPWA />
        <Routes>
          {/* Public routes — no nav bar */}
          <Route path="/" element={<Landing />} />
          <Route
            path="/reset-password"
            element={
              <Suspense fallback={<PageLoader />}>
                <ResetPassword />
              </Suspense>
            }
          />

          {/* Design system preview — development only */}
          {UIPreview && (
            <Route
              path="/ui-preview"
              element={
                <Suspense fallback={<PageLoader />}>
                  <UIPreview />
                </Suspense>
              }
            />
          )}

          {/* Legacy scan route — no nav bar (dark theme page) */}
          <Route
            path="/scan"
            element={
              <ProtectedRoute>
                <Suspense fallback={<PageLoader />}>
                  <Home />
                </Suspense>
              </ProtectedRoute>
            }
          />

          {/* Authenticated routes — AppShell handles the auth guard + BottomNav */}
          <Route
            element={
              <Suspense fallback={<PageLoader />}>
                <AppShell />
              </Suspense>
            }
          >
            <Route path="/field-setup"  element={<FieldSetup />} />
            <Route path="/dashboard"    element={<Dashboard />} />
            <Route path="/fields/:id"   element={<FieldDetail />} />
            <Route path="/history"      element={<ScanHistoryPage />} />
            <Route path="/map"          element={<FarmMap />} />
            <Route path="/insights"     element={<InsightsFeed />} />
            <Route path="/weather"      element={<WeatherDetail />} />
            <Route path="/profile"      element={<Profile />} />
          </Route>

          {/* 404 catch-all */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
