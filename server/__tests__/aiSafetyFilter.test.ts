/**
 * aiSafetyFilter unit tests.
 *
 * Verifies that:
 *  1. Safe results pass through unchanged.
 *  2. Results recommending banned pesticides are redacted.
 *  3. Results with implausibly high dosages are redacted.
 *  4. Redacted results preserve the disease/severity diagnosis.
 */

import { applySafetyFilter } from '../services/aiSafetyFilter'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'

// ── Mock the logger so tests don't emit log lines ─────────────────────────────
jest.mock('../services/logger', () => ({
  __esModule: true,
  default: {
    info:  jest.fn(),
    warn:  jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}))

const safe: DiseaseAnalysis = {
  disease: 'Early Blight',
  confidence: 88,
  severity: 'Medium',
  affectedArea: '30%',
  treatment: {
    pesticide: 'Mancozeb 75WP',
    dosage: '2.5g per litre of water',
    schedule: 'Every 7 days for 3 applications',
  },
  description: 'Fungal disease on lower leaves.',
}

const SAFE_FALLBACK_TEXT = 'Consult your local agricultural extension officer'

describe('applySafetyFilter — safe results pass through', () => {
  it('returns safe result unchanged', () => {
    const result = applySafetyFilter(safe)
    expect(result).toEqual(safe)
  })

  it('returns safe result when pesticide is "None required"', () => {
    const healthy: DiseaseAnalysis = {
      ...safe,
      disease: 'Healthy',
      treatment: { pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' },
    }
    expect(applySafetyFilter(healthy)).toEqual(healthy)
  })
})

describe('applySafetyFilter — banned ingredients', () => {
  it('redacts treatment when pesticide contains "paraquat"', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Paraquat Dichloride', dosage: '2ml/L', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
    expect(result.treatment.dosage).toBe('N/A')
    expect(result.treatment.schedule).toBe('N/A')
  })

  it('redacts treatment for chlorpyrifos', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Chlorpyrifos 500EC', dosage: '2ml/L', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
  })

  it('redacts treatment for DDT', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'DDT 75% WP', dosage: '1g/L', schedule: 'Weekly' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
  })

  it('is case-insensitive for banned ingredients', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'ENDOSULFAN 35EC', dosage: '1ml/L', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
  })

  it('preserves disease and severity when redacting', () => {
    const result = applySafetyFilter({
      ...safe,
      disease: 'Late Blight',
      severity: 'High',
      treatment: { pesticide: 'Paraquat', dosage: '2ml/L', schedule: 'Once' },
    })
    expect(result.disease).toBe('Late Blight')
    expect(result.severity).toBe('High')
  })
})

describe('applySafetyFilter — implausible dosages', () => {
  it('redacts treatment when dosage is 100g/L', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Mancozeb', dosage: '100g/L', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
  })

  it('redacts treatment when dosage is 500ml per litre', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Mancozeb', dosage: '500ml per litre', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toContain(SAFE_FALLBACK_TEXT)
  })

  it('does NOT redact for low dosages like 2.5g per litre', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Mancozeb', dosage: '2.5g per litre of water', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toBe('Mancozeb')
  })

  it('does NOT redact for dosages expressed differently like 10ml/L', () => {
    const result = applySafetyFilter({
      ...safe,
      treatment: { pesticide: 'Mancozeb', dosage: '10ml/L', schedule: 'Once' },
    })
    expect(result.treatment.pesticide).toBe('Mancozeb')
  })
})
