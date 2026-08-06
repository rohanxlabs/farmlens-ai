import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import Home from './pages/Home'
import Landing from './pages/Landing'
import FieldSetup from './pages/FieldSetup'
import Dashboard from './pages/Dashboard'
import FieldDetail from './pages/FieldDetail'
import ScanHistoryPage from './pages/ScanHistoryPage'
import FarmMap from './pages/FarmMap'
import InsightsFeed from './pages/InsightsFeed'
import WeatherDetail from './pages/WeatherDetail'
import Profile from './pages/Profile'
import UIPreview from './pages/UIPreview'
import InstallPWA from './components/InstallPWA'
import ProtectedRoute from './components/auth/ProtectedRoute'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <InstallPWA />
        <Routes>
          <Route path="/" element={<Landing />} />
          {/* Legacy scan route — kept as fallback until Dashboard is confirmed solid */}
          <Route
            path="/scan"
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            }
          />
          <Route
            path="/field-setup"
            element={
              <ProtectedRoute>
                <FieldSetup />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/fields/:id"
            element={
              <ProtectedRoute>
                <FieldDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/history"
            element={
              <ProtectedRoute>
                <ScanHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/map"
            element={
              <ProtectedRoute>
                <FarmMap />
              </ProtectedRoute>
            }
          />
          <Route
            path="/insights"
            element={
              <ProtectedRoute>
                <InsightsFeed />
              </ProtectedRoute>
            }
          />
          <Route
            path="/weather"
            element={
              <ProtectedRoute>
                <WeatherDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route path="/ui-preview" element={<UIPreview />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}