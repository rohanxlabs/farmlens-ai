/**
 * Shared API client.
 *
 * Provides `authFetch` — a thin wrapper around `fetch` that automatically
 * attaches the Bearer token from localStorage, so no individual page or
 * component needs to duplicate the `authHeaders()` helper.
 *
 * Usage:
 *   import { authFetch } from '../lib/api'
 *   const data = await authFetch('/api/fields').then(r => r.json())
 */

/** Returns the stored JWT or null. */
export function getToken(): string | null {
  return localStorage.getItem('farmlens_token')
}

/**
 * Builds Authorization headers when a token exists.
 * Returns an empty object when unauthenticated so callers can spread it safely.
 */
export function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Drop-in replacement for `fetch` that injects the Authorization header.
 * All other options (method, body, headers) are passed through unchanged.
 * Additional caller-provided headers are merged after the auth header,
 * so callers can still set Content-Type etc.
 */
export function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const merged: RequestInit = {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    },
  }
  return fetch(input, merged)
}
