import { validateCoordinates } from '../services/coordinates'

describe('validateCoordinates', () => {
  it('accepts omitted coordinates', () => {
    expect(validateCoordinates(undefined, undefined)).toEqual({ status: 'absent' })
  })

  it('accepts finite latitude and longitude in range', () => {
    expect(validateCoordinates(40.7, -74)).toEqual({ status: 'valid', lat: 40.7, lon: -74 })
  })

  it.each([
    [91, 0],
    [0, -181],
    [Number.NaN, 0],
    [0, Number.POSITIVE_INFINITY],
    [40, undefined],
    ['40', '20'],
  ])('rejects invalid coordinate pair %o', (lat, lon) => {
    expect(validateCoordinates(lat, lon).status).toBe('invalid')
  })
})
