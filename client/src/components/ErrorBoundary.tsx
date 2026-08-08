import { Component, type ReactNode, type ErrorInfo } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

/**
 * Reports an error to the configured error-reporting endpoint.
 * When VITE_SENTRY_DSN is set, errors are sent to Sentry via their
 * fetch-based transport so we have no @sentry/react dependency.
 * When unset the function is a no-op — dev and unconfigured prod both work.
 */
function reportError(error: Error, context?: string): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
  if (!dsn) {
    // No DSN — just log locally; no network call
    return
  }
  // Lightweight Sentry envelope transport (no SDK dependency required)
  try {
    const { host, pathname } = new URL(dsn)
    // DSN format: https://<key>@<host>/<project-id>
    const projectId = pathname.replace('/', '')
    const endpoint  = `https://${host}/api/${projectId}/envelope/`
    const envelope  = JSON.stringify({
      event_id: crypto.randomUUID(),
      platform:  'javascript',
      level:     'error',
      exception: {
        values: [{
          type:       error.name,
          value:      error.message,
          stacktrace: { frames: [] },
        }],
      },
      contexts: context ? { component: { name: context } } : undefined,
    })
    // Fire-and-forget — never block the UI on reporting
    fetch(endpoint, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    envelope,
      keepalive: true,
    }).catch(() => { /* silent — error reporter must never throw */ })
  } catch {
    // DSN parse failure or anything else — stay silent
  }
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
    console.error('[ErrorBoundary]', error, info.componentStack)
    reportError(error, info.componentStack ?? undefined)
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
