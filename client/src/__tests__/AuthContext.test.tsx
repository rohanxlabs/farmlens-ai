import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { AuthProvider, useAuth } from '../context/AuthContext'

// ── Mock api.ts so setAccessToken side-effect is captured ────────────────────
// vi.mock is hoisted, so the mock fn must be created with vi.hoisted() to
// avoid a "Cannot access before initialization" ReferenceError.
const { mockSetAccessToken } = vi.hoisted(() => ({
  mockSetAccessToken: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  setAccessToken: mockSetAccessToken,
  // default export used by other parts of the app
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

// ── Helper: a simple consumer component that exposes context values via text ──
function Consumer() {
  const { user, loading, accessToken } = useAuth()
  if (loading) return <p>loading</p>
  if (!user) return <p>logged-out</p>
  return (
    <p>
      {user.email}|{accessToken}
    </p>
  )
}

function renderWithProvider() {
  return render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>
  )
}

// ── Helpers: stub global fetch ────────────────────────────────────────────────
// vi.stubGlobal is DOM-safe (no `global` keyword) so tsc in bundler mode is happy.
function mockFetchOk(body: object) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
    ok: true,
    json: async () => body,
  } as unknown as Response))
}

function mockFetchFail(status = 401) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({
    ok: false,
    status,
    json: async () => ({ error: 'Unauthorized' }),
  } as unknown as Response))
}

beforeEach(() => {
  mockSetAccessToken.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('AuthProvider — mount / silent refresh', () => {
  it('starts in loading state then resolves to logged-out when refresh fails', async () => {
    mockFetchFail()
    renderWithProvider()

    // Initially loading
    expect(screen.getByText('loading')).toBeInTheDocument()

    // After the fetch settles
    await waitFor(() => expect(screen.getByText('logged-out')).toBeInTheDocument())
  })

  it('resolves to logged-in when the refresh cookie is valid', async () => {
    mockFetchOk({
      accessToken: 'tok-abc',
      user: { id: 'u1', email: 'farmer@test.com', emailVerified: true },
    })

    renderWithProvider()
    await waitFor(() => expect(screen.getByText('farmer@test.com|tok-abc')).toBeInTheDocument())
    // api.ts store must be kept in sync
    expect(mockSetAccessToken).toHaveBeenCalledWith('tok-abc')
  })
})

describe('signInWithEmail', () => {
  it('sets user and accessToken after a successful login', async () => {
    // First call = mount refresh (fail → logged-out)
    // Second call = signInWithEmail (succeed)
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          accessToken: 'tok-login',
          user: { id: 'u2', email: 'test@farm.com', emailVerified: true },
        }),
      } as unknown as Response))

    function SignInButton() {
      const { signInWithEmail, user, loading } = useAuth()
      if (loading) return <p>loading</p>
      if (user) return <p>{user.email}</p>
      return (
        <button onClick={() => signInWithEmail('test@farm.com', 'pw123')}>login</button>
      )
    }

    render(
      <AuthProvider>
        <SignInButton />
      </AuthProvider>
    )

    await waitFor(() => screen.getByText('login'))
    await act(async () => {
      screen.getByText('login').click()
    })
    await waitFor(() => expect(screen.getByText('test@farm.com')).toBeInTheDocument())
    expect(mockSetAccessToken).toHaveBeenCalledWith('tok-login')
  })

  it('throws when the server returns an error', async () => {
    // mount refresh fails → logged-out
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) } as unknown as Response)
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: 'Invalid credentials' }),
      } as unknown as Response))

    let caughtMessage = ''
    function TryLogin() {
      const { signInWithEmail, loading } = useAuth()
      if (loading) return <p>loading</p>
      return (
        <button
          onClick={async () => {
            try {
              await signInWithEmail('x@x.com', 'wrong')
            } catch (e) {
              caughtMessage = (e as Error).message
            }
          }}
        >
          login
        </button>
      )
    }

    render(<AuthProvider><TryLogin /></AuthProvider>)
    await waitFor(() => screen.getByText('login'))
    await act(async () => { screen.getByText('login').click() })
    await waitFor(() => expect(caughtMessage).toBe('Invalid credentials'))
  })
})

describe('signOut', () => {
  it('clears user and accessToken on sign-out', async () => {
    // mount refresh succeeds, then logout call succeeds
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          accessToken: 'tok-so',
          user: { id: 'u3', email: 'so@farm.com', emailVerified: true },
        }),
      } as unknown as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) } as unknown as Response))

    function SignOutButton() {
      const { signOut, user, loading } = useAuth()
      if (loading) return <p>loading</p>
      if (!user) return <p>logged-out</p>
      return <button onClick={signOut}>logout</button>
    }

    render(<AuthProvider><SignOutButton /></AuthProvider>)
    await waitFor(() => screen.getByText('logout'))
    await act(async () => { screen.getByText('logout').click() })
    await waitFor(() => expect(screen.getByText('logged-out')).toBeInTheDocument())
    expect(mockSetAccessToken).toHaveBeenLastCalledWith(null)
  })
})
