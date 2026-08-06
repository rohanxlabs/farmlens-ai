import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import AuthModal from '../components/auth/AuthModal'

// ── Mock AuthContext ──────────────────────────────────────────────────────────
const mockSignIn    = vi.fn()
const mockSignUp    = vi.fn()
const mockForgotPwd = vi.fn()
const mockResendV   = vi.fn()

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    signInWithEmail:    mockSignIn,
    signUpWithEmail:    mockSignUp,
    forgotPassword:     mockForgotPwd,
    resendVerification: mockResendV,
  }),
}))

// Default props
const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  onSuccess: vi.fn(),
}

beforeEach(() => {
  vi.clearAllMocks()
})

// ── Visibility ────────────────────────────────────────────────────────────────

describe('AuthModal visibility', () => {
  it('renders nothing when isOpen is false', () => {
    render(<AuthModal {...defaultProps} isOpen={false} />)
    expect(screen.queryByText('FarmLens AI')).not.toBeInTheDocument()
  })

  it('renders the login form by default when isOpen is true', () => {
    render(<AuthModal {...defaultProps} />)
    expect(screen.getByText('FarmLens AI')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('your@email.com')).toBeInTheDocument()
  })
})

// ── Login view ────────────────────────────────────────────────────────────────

describe('Login view', () => {
  it('shows "Log in" submit button', () => {
    render(<AuthModal {...defaultProps} />)
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('calls signInWithEmail and closes on successful login', async () => {
    mockSignIn.mockResolvedValueOnce(undefined)
    render(<AuthModal {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'farmer@test.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Password (6+ characters)'), {
      target: { value: 'secret123' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    })

    expect(mockSignIn).toHaveBeenCalledWith('farmer@test.com', 'secret123')
    expect(defaultProps.onClose).toHaveBeenCalled()
    expect(defaultProps.onSuccess).toHaveBeenCalled()
  })

  it('displays an error message when login fails', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('Invalid credentials'))
    render(<AuthModal {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'bad@test.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Password (6+ characters)'), {
      target: { value: 'wrong' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    })

    await waitFor(() => expect(screen.getByText('Invalid credentials')).toBeInTheDocument())
  })

  it('navigates to the forgot password view', () => {
    render(<AuthModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Forgot your password?'))
    expect(screen.getByText("Enter your email and we'll send a reset link.")).toBeInTheDocument()
  })
})

// ── Signup view ───────────────────────────────────────────────────────────────

describe('Signup view', () => {
  function openSignup() {
    render(<AuthModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Create an account'))
  }

  it('switches to signup view when "Create an account" is clicked', () => {
    openSignup()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
  })

  it('calls signUpWithEmail on form submit', async () => {
    mockSignUp.mockResolvedValueOnce({ needsConfirmation: false })
    openSignup()

    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'new@farm.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Password (6+ characters)'), {
      target: { value: 'password1' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    })

    expect(mockSignUp).toHaveBeenCalledWith('new@farm.com', 'password1')
    expect(defaultProps.onClose).toHaveBeenCalled()
  })

  it('shows verify_notice view when needsConfirmation is true', async () => {
    mockSignUp.mockResolvedValueOnce({ needsConfirmation: true })
    openSignup()

    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'unverified@farm.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Password (6+ characters)'), {
      target: { value: 'password1' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    })

    await waitFor(() =>
      expect(screen.getByText(/verification link has been sent/i)).toBeInTheDocument()
    )
  })
})

// ── Forgot password view ──────────────────────────────────────────────────────

describe('Forgot password view', () => {
  function openForgot() {
    render(<AuthModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Forgot your password?'))
  }

  it('calls forgotPassword and transitions to forgot_sent view', async () => {
    mockForgotPwd.mockResolvedValueOnce(undefined)
    openForgot()

    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'farmer@test.com' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    })

    expect(mockForgotPwd).toHaveBeenCalledWith('farmer@test.com')
    await waitFor(() =>
      expect(screen.getByText(/reset link has been sent/i)).toBeInTheDocument()
    )
  })

  it('navigates back to login when "Back to log in" is clicked', () => {
    openForgot()
    fireEvent.click(screen.getByText(/← Back to log in/))
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})

// ── Verify notice view ────────────────────────────────────────────────────────

describe('Verify notice view', () => {
  async function openVerifyNotice() {
    mockSignUp.mockResolvedValueOnce({ needsConfirmation: true })
    render(<AuthModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Create an account'))
    fireEvent.change(screen.getByPlaceholderText('your@email.com'), {
      target: { value: 'v@farm.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Password (6+ characters)'), {
      target: { value: 'password1' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    })
    await waitFor(() =>
      expect(screen.getByText(/verification link has been sent/i)).toBeInTheDocument()
    )
  }

  it('calls resendVerification when the resend button is clicked', async () => {
    mockResendV.mockResolvedValueOnce(undefined)
    await openVerifyNotice()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }))
    })

    expect(mockResendV).toHaveBeenCalled()
  })

  it('closes modal when "Continue to app →" is clicked', async () => {
    await openVerifyNotice()
    fireEvent.click(screen.getByText('Continue to app →'))
    expect(defaultProps.onClose).toHaveBeenCalled()
  })
})
