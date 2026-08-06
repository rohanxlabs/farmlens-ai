/**
 * Shared API client.
 *
 * `authFetch` is the standard way to call any authenticated API endpoint.
 * It reads the access token from the module-level store that AuthContext
 * writes to after login/refresh, so no individual page needs to handle tokens.
 *
 * Usage:
 *   import { authFetch } from '../lib/api'
 *   const data = await authFetch('/api/fields').then(r => r.json())
 *
 * Token storage:
 *   Access tokens are held in memory (not localStorage) to avoid XSS exposure.
 *   AuthContext calls setAccessToken() after every login/refresh, which updates
 *   the module-level reference used here.
 */

let _accessToken: string | null = null

/**
 * Called by AuthContext whenever the access token changes (login, refresh, logout).
 * This is the only write path — no other code should call this directly.
 */
export function setAccessToken(token: string | null): void {
  _accessToken = token
}

/** Returns the current access token or null if not authenticated. */
export function getToken(): string | null {
  return _accessToken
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
    credentials: 'include', // ensure cookies (refresh token) travel with every request
    headers: {
      ...authHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    },
  }
  return fetch(input, merged)
}
