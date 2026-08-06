import { isValidEmail, FIELD_NAME_MAX, CROP_NAME_MAX, ALLOWED_UNITS, ALLOWED_LANGUAGES } from '../services/validation'

describe('isValidEmail', () => {
  describe('valid addresses', () => {
    it.each([
      'user@example.com',
      'farmer+tag@sub.domain.io',
      'a@b.co',
      'first.last@domain.org',
      'user123@mail.example.co.uk',
    ])('accepts %s', (email) => {
      expect(isValidEmail(email)).toBe(true)
    })
  })

  describe('invalid addresses', () => {
    it.each([
      '',
      'not-an-email',
      '@missinglocal.com',
      'missingat.com',
      'missing@tld',
      'has spaces@domain.com',
      null,
      undefined,
      42,
      {},
    ])('rejects %s', (value) => {
      expect(isValidEmail(value)).toBe(false)
    })
  })
})

describe('constants', () => {
  it('FIELD_NAME_MAX is a positive integer', () => {
    expect(typeof FIELD_NAME_MAX).toBe('number')
    expect(FIELD_NAME_MAX).toBeGreaterThan(0)
  })

  it('CROP_NAME_MAX is a positive integer', () => {
    expect(typeof CROP_NAME_MAX).toBe('number')
    expect(CROP_NAME_MAX).toBeGreaterThan(0)
  })

  it('ALLOWED_UNITS contains metric and imperial', () => {
    expect(ALLOWED_UNITS).toContain('metric')
    expect(ALLOWED_UNITS).toContain('imperial')
  })

  it('ALLOWED_LANGUAGES contains en', () => {
    expect(ALLOWED_LANGUAGES).toContain('en')
  })
})
