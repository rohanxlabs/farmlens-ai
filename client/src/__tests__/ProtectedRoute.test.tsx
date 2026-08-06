import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProtectedRoute from '../components/auth/ProtectedRoute'

// ── Mock AuthContext so we can control user/loading independently ─────────────
const mockUseAuth = vi.fn()
vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

function wrap(children: React.ReactNode, initialPath = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      {children}
    </MemoryRouter>
  )
}

describe('ProtectedRoute', () => {
  it('renders loading screen while auth state is resolving', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true })
    wrap(
      <ProtectedRoute>
        <p>Protected content</p>
      </ProtectedRoute>
    )
    expect(screen.getByText(/loading/i)).toBeInTheDocument()
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('redirects to "/" when there is no user and loading is false', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false })
    wrap(
      <ProtectedRoute>
        <p>Protected content</p>
      </ProtectedRoute>
    )
    // Should not render children
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument()
  })

  it('renders children when the user is authenticated', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', email: 'farmer@test.com' },
      loading: false,
    })
    wrap(
      <ProtectedRoute>
        <p>Protected content</p>
      </ProtectedRoute>
    )
    expect(screen.getByText('Protected content')).toBeInTheDocument()
  })
})
