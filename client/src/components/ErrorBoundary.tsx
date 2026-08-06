import { Component, type ReactNode, type ErrorInfo } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

/**
 * Top-level React error boundary.
 * Catches render/lifecycle errors that would otherwise produce a blank screen.
 * Mounted once in main.tsx around <App />.
 */
export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // In production you'd send this to a monitoring service (Sentry, etc.)
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4 px-5 text-center">
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">
            Something went wrong
          </p>
          <h1 className="font-display text-2xl font-semibold text-ink">
            Unexpected error
          </h1>
          {this.state.message && (
            <p className="font-mono text-xs text-rust max-w-sm">{this.state.message}</p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="font-sans text-sm text-moss border border-moss rounded-xl px-5 py-2 mt-2"
          >
            Reload page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
