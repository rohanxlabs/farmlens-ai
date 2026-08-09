/**
 * InsightsFeed.test.tsx
 *
 * Tests for the InsightsFeed page component.
 * Covers: loading state, empty state, insight rendering,
 *         filter chips, expand/collapse, and generate button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import InsightsFeed from '../pages/InsightsFeed'

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => mockNavigate }
})

const mockAuthFetch = vi.fn()
vi.mock('../lib/api', () => ({ authFetch: (...args: any[]) => mockAuthFetch(...args) }))

// Stub geolocation so it's a no-op in jsdom
Object.defineProperty(globalThis.navigator, 'geolocation', {
  value: { getCurrentPosition: vi.fn() },
  configurable: true,
})

// ── Helpers ───────────────────────────────────────────────────────────────────

const NOW = new Date().toISOString()

const SAMPLE_INSIGHTS = [
  {
    id: 'i1',
    field_id: 'f1',
    type: 'warn',
    message: 'Blight risk detected on North Block',
    why_text: 'Three recent scans showed Early Blight.',
    signals: ['scan_blight'],
    confidence: 82,
    created_at: NOW,
  },
  {
    id: 'i2',
    field_id: null,
    type: 'water',
    message: 'Irrigate today — high temperature forecast',
    why_text: 'Temperature exceeds 38°C with low humidity.',
    signals: ['weather_heat'],
    confidence: 75,
    created_at: NOW,
  },
  {
    id: 'i3',
    field_id: null,
    type: 'info',
    message: 'Good spray window this afternoon',
    why_text: 'Wind below 15 km/h and no rain expected.',
    signals: ['weather_wind'],
    confidence: 90,
    created_at: NOW,
  },
]

const SAMPLE_FIELDS = [{ id: 'f1', name: 'North Block' }]

function mockFetchAll(insights = SAMPLE_INSIGHTS, fields = SAMPLE_FIELDS) {
  // fetchAll calls authFetch twice concurrently via Promise.all:
  //   authFetch('/api/insights') and authFetch('/api/fields')
  mockAuthFetch
    .mockResolvedValueOnce({ ok: true, json: async () => insights })
    .mockResolvedValueOnce({ ok: true, json: async () => fields })
}

function renderFeed() {
  return render(
    <MemoryRouter>
      <InsightsFeed />
    </MemoryRouter>
  )
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks()
})

describe('InsightsFeed — loading / empty states', () => {
  it('shows a loading indicator on mount', () => {
    // Never resolves — component stays in loading state
    mockAuthFetch.mockReturnValue(new Promise(() => {}))
    renderFeed()
    // PageLoader renders a spinner — we verify the content heading is absent
    expect(screen.queryByText('AI Insights')).not.toBeInTheDocument()
  })

  it('shows heading but no insight rows when no insights are returned', async () => {
    mockFetchAll([], [])
    renderFeed()
    await waitFor(() =>
      expect(screen.getByText('AI Insights')).toBeInTheDocument()
    )
    // No insights rendered
    expect(screen.queryByText('Blight risk detected')).not.toBeInTheDocument()
  })
})

describe('InsightsFeed — insight rendering', () => {
  it('renders insight messages after load', async () => {
    mockFetchAll()
    renderFeed()
    await waitFor(() =>
      expect(screen.getByText('Blight risk detected on North Block')).toBeInTheDocument()
    )
    expect(screen.getByText('Irrigate today — high temperature forecast')).toBeInTheDocument()
    expect(screen.getByText('Good spray window this afternoon')).toBeInTheDocument()
  })

  it('expands an insight to show why_text on click', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('Blight risk detected on North Block')

    // why_text should be hidden initially
    expect(screen.queryByText('Three recent scans showed Early Blight.')).not.toBeInTheDocument()

    // Click the insight row to expand it
    fireEvent.click(screen.getByText('Blight risk detected on North Block'))

    await waitFor(() =>
      expect(screen.getByText('Three recent scans showed Early Blight.')).toBeInTheDocument()
    )
  })

  it('collapses an expanded insight on second click', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('Blight risk detected on North Block')

    fireEvent.click(screen.getByText('Blight risk detected on North Block'))
    await waitFor(() =>
      expect(screen.getByText('Three recent scans showed Early Blight.')).toBeInTheDocument()
    )

    fireEvent.click(screen.getByText('Blight risk detected on North Block'))
    await waitFor(() =>
      expect(screen.queryByText('Three recent scans showed Early Blight.')).not.toBeInTheDocument()
    )
  })
})

describe('InsightsFeed — filter chips', () => {
  it('filters to only warn-type insights when "Alerts" is clicked', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('Blight risk detected on North Block')

    fireEvent.click(screen.getByRole('button', { name: 'Alerts' }))

    await waitFor(() => {
      expect(screen.getByText('Blight risk detected on North Block')).toBeInTheDocument()
      expect(screen.queryByText('Irrigate today — high temperature forecast')).not.toBeInTheDocument()
      expect(screen.queryByText('Good spray window this afternoon')).not.toBeInTheDocument()
    })
  })

  it('filters to only water-type insights when "Irrigation" is clicked', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('Blight risk detected on North Block')

    fireEvent.click(screen.getByRole('button', { name: 'Irrigation' }))

    await waitFor(() => {
      expect(screen.queryByText('Blight risk detected on North Block')).not.toBeInTheDocument()
      expect(screen.getByText('Irrigate today — high temperature forecast')).toBeInTheDocument()
    })
  })

  it('"All" chip restores all insights after filtering', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('Blight risk detected on North Block')

    fireEvent.click(screen.getByRole('button', { name: 'Alerts' }))
    await waitFor(() =>
      expect(screen.queryByText('Good spray window this afternoon')).not.toBeInTheDocument()
    )

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    await waitFor(() =>
      expect(screen.getByText('Good spray window this afternoon')).toBeInTheDocument()
    )
  })
})

describe('InsightsFeed — generate button', () => {
  it('calls POST /api/insights/generate and refreshes on click', async () => {
    mockFetchAll()
    renderFeed()
    await screen.findByText('AI Insights')

    // POST generate + follow-up fetchAll (two concurrent calls)
    mockAuthFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })

    fireEvent.click(screen.getByRole('button', { name: /refresh insights/i }))

    await waitFor(() => {
      const postCall = mockAuthFetch.mock.calls.find(
        (c: any[]) => c[0] === '/api/insights/generate' && c[1]?.method === 'POST'
      )
      expect(postCall).toBeTruthy()
    })
  })
})
