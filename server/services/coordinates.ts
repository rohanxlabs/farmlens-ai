export type CoordinateValidation =
  | { status: 'absent' }
  | { status: 'valid'; lat: number; lon: number }
  | { status: 'invalid'; message: string }

export function validateCoordinates(lat: unknown, lon: unknown): CoordinateValidation {
  if (lat === undefined && lon === undefined) return { status: 'absent' }
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return { status: 'invalid', message: 'lat and lon must both be finite numbers' }
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { status: 'invalid', message: 'lat and lon must both be finite numbers' }
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { status: 'invalid', message: 'lat must be -90..90 and lon must be -180..180' }
  }
  return { status: 'valid', lat, lon }
}
