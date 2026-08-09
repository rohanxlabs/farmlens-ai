/**
 * Dashboard.test.tsx
 *
 * Tests for the Dashboard page component.
 * Focuses on: loading state, rendering after data load, health score display,
 *             disease risk level, and scan/insight summary cards.
 *
 * The Dashboard is the most complex page — heavy on state and side effects —
 * so we test the key observable behaviours rather than every internal detail.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Dashboard from '../pages/Dashboard'

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useNavigate:     () => vi.fn(),
    useSearchParams: () => [new URLSearchParams()],
    useLocation:     () => ({ state: null, pathname: '/dashboard' }),
  }
})

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'farmer@test.com', emailVerified: true } }),
}))

// useScanAnalysis makes its own authFetch calls — stub it out entirely
vi.mock('../hooks/useScanAnalysis', () => ({
  useScanAnalysis: () => ({
    fields: [],
    selectedFieldId: null,
    setSelectedFieldId: vi.fn(),
    result: null,
    isLoading: false,
    error: null,
    handleAnalyze: vi.fn(),
    clearResult: vi.fn(),
  }),
}))

// Stub geolocation (weather fetch uses plain fetch with position coords)
Object.defineProperty(globalThis.navigator, 'geolocation', {
  value: { getCurrentPosition: vi.fn() },
  configurable: true,
})

const mockAuthFetch = vi.fn()
vi.mock('../lib/api', () => ({ authFetch: (...args: any[]) => mockAuthFetch(...args) }))

// ── Fixtures ──────────────────────────────────────────────────────────────────

const FIELDS = [
  { id: 'f1', user_id: 'u1', name: 'North Block', crop: 'Tomato', acreage: 5,
    health_score: 85, previous_health_score: 78, created_at: new Date().toISOString() },
]

const SCANS = [
  { id: 1, disease: 'Early Blight', confidence: 80, severity: 'Medium',
    affected_area: '30%', created_at: new Date().toISOString(), field_id: 'f1' },
  { id: 2, disease: 'Healthy', confidence: 95, severity: 'None',
    affected_area: 'N/A', created_at: new Date().toISOString(), field_id: 'f1' },
]

const INSIGHTS = [
  { id: 'i1', type: 'warn', message: 'Blight risk on North Block',
    why_text: 'Scan detected early blight.', field_id: 'f1' },
]

/**
 * Mock the three parallel authFetch calls Dashboard makes on mount:
 *   Promise.all([/api/fields, /api/scans, /api/insights?limit=3])
 */
function mockDashboardFetches(
  fields = FIELDS,
  scans  = SCANS,
  insights = INSIGHTS,
) {
  mockAuthFetch
    .mockResolvedValueOnce({ ok: true, json: async () => fields })   // /api/fields
    .mockResolvedValueOnce({ ok: true, json: async () => scans })    // /api/scans
    .mockResolvedValueOnce({ ok: true, json: async () => insights }) // /api/insights
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  )
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks()
  // Reset the default return value to a pending promise so the component
  // starts in a loading state by default unless a test sets its own mocks.
  // Each test that needs data loaded must call mockDashboardFetches() first.
  mockAuthFetch.mockResolvedValue(new Promise(() => {}))
})

describe('Dashboard — loading state', () => {
  it('shows a loading indicator before data arrives', () => {
    // authFetch is already set to never-resolve by beforeEach
    renderDashboard()
    // PageLoader replaces the full page while dataLoading=true
    // Neither a greeting nor the brand is visible during loading
    expect(screen.queryByText('FarmLens AI')).not.toBeInTheDocument()
  })
})

describe('Dashboard — data loaded', () => {
  it('renders the FarmLens AI brand after data loads', async () => {
    mockDashboardFetches()
    renderDashboard()
    // After data loads the loading screen goes away and the brand is visible
    await waitFor(() =>
      expect(screen.getByText('FarmLens AI')).toBeInTheDocument()
    )
  })

  it('shows the health score (85) in the AI Farm Health card', async () => {
    mockDashboardFetches()
    renderDashboard()
    await waitFor(() =>
      expect(screen.getByText('FarmLens AI')).toBeInTheDocument()
    )
    // avgHealthScore([{health_score: 85}]) = 85, rendered as large number
    expect(screen.getByText('85')).toBeInTheDocument()
    // Also rendered as a percentage in the field health card
    expect(screen.getByText('85%')).toBeInTheDocument()
  })

  it('shows the disease risk pill (HIGH — 1 unhealthy out of 2 scans = 0.5 ratio)', async () => {
    mockDashboardFetches()
    renderDashboard()
    await waitFor(() =>
      expect(screen.getByText('FarmLens AI')).toBeInTheDocument()
    )
    // diseaseRiskLevel: ratio 0.5 is not < 0.5, so → HIGH
    expect(screen.getByText('HIGH')).toBeInTheDocument()
  })

  it('renders insight messages on the dashboard', async () => {
    mockDashboardFetches()
    renderDashboard()
    await waitFor(() =>
      expect(screen.getByText('Blight risk on North Block')).toBeInTheDocument()
    )
  })
})

describe('Dashboard — empty state (no fields)', () => {
  it('shows the welcome panel when no fields exist', async () => {
    mockDashboardFetches([], [], [])
    renderDashboard()
    await waitFor(() =>
      expect(screen.getByText('Welcome to FarmLens AI')).toBeInTheDocument()
    )
  })
})
