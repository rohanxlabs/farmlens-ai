import { getReadinessState } from '../services/readiness'

describe('getReadinessState', () => {
  it('returns not ready when the database is unconfigured', () => {
    expect(getReadinessState(false, false, false)).toMatchObject({
      httpStatus: 503,
      body: { status: 'not_ready', db: 'unconfigured', schema: 'not_ready' },
    })
  })

  it('returns not ready when migration readiness has not been established', () => {
    expect(getReadinessState(true, true, false)).toMatchObject({
      httpStatus: 503,
      body: { status: 'not_ready', db: 'connected', schema: 'not_ready' },
    })
  })

  it('returns ready only after the database is reachable and migrations succeeded', () => {
    expect(getReadinessState(true, true, true)).toMatchObject({
      httpStatus: 200,
      body: { status: 'ok', db: 'connected', schema: 'ready' },
    })
  })
})
