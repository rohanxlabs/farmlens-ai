export interface ReadinessResult {
  httpStatus: 200 | 503
  body: { status: 'ok' | 'error' | 'not_ready'; db: 'connected' | 'unconfigured' | 'unreachable'; schema: 'ready' | 'not_ready' }
}

export function getReadinessState(
  databaseConfigured: boolean,
  databaseConnected: boolean,
  schemaReady: boolean
): ReadinessResult {
  if (!databaseConfigured) {
    return { httpStatus: 503, body: { status: 'not_ready', db: 'unconfigured', schema: 'not_ready' } }
  }
  if (!databaseConnected) {
    return { httpStatus: 503, body: { status: 'error', db: 'unreachable', schema: 'not_ready' } }
  }
  if (!schemaReady) {
    return { httpStatus: 503, body: { status: 'not_ready', db: 'connected', schema: 'not_ready' } }
  }
  return { httpStatus: 200, body: { status: 'ok', db: 'connected', schema: 'ready' } }
}
