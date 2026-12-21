import { applySafetyFilter, sanitizeChemicalAdviceText } from '../services/aiSafetyFilter'
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'

jest.mock('../services/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}))

const base: DiseaseAnalysis = {
  disease: 'Candidate: Early Blight',
  confidence: 70,
  severity: 'Medium',
  affectedArea: '20%',
  treatment: { pesticide: 'Fungicide X', dosage: '2 ml/L', schedule: 'Weekly' },
  description: 'Visible leaf spots; confirm locally.',
}

describe('applySafetyFilter', () => {
  it('removes chemical name, dosage, and schedule even when the model supplies plausible values', () => {
    const result = applySafetyFilter(base)
    expect(result.treatment).toEqual({
      pesticide: 'Chemical recommendations are not provided by FarmLens.',
      dosage: 'N/A',
      schedule: 'N/A',
    })
    expect(result.disease).toBe(base.disease)
    expect(result.description).toBe(base.description)
  })

  it('clears chemical fields from uncertain plant results too', () => {
    const result = applySafetyFilter({ ...base, disease: 'Uncertain' })
    expect(result.treatment.dosage).toBe('N/A')
    expect(result.treatment.schedule).toBe('N/A')
  })

  it('removes chemical application text if it appears in the description', () => {
    const result = applySafetyFilter({
      ...base,
      description: 'Use Mancozeb at 2 g per litre every week.',
    })
    expect(result.description).toMatch(/Chemical application content was removed/)
    expect(result.description).not.toMatch(/Mancozeb|2 g per litre/i)
  })

  it('returns a no-treatment state for healthy plants', () => {
    const result = applySafetyFilter({ ...base, disease: 'Healthy' })
    expect(result.treatment).toEqual({ pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' })
  })

  it('returns an empty evidence state for non-crop images', () => {
    const result = applySafetyFilter({ ...base, disease: 'Not a crop image' })
    expect(result.treatment).toEqual({ pesticide: 'N/A', dosage: 'N/A', schedule: 'N/A' })
    expect(result.managementAdvice).toEqual([])
    expect(result.sources).toEqual([])
  })
})

describe('sanitizeChemicalAdviceText', () => {
  it('replaces chat replies containing chemical products or application rates', () => {
    expect(sanitizeChemicalAdviceText('Use Mancozeb at 2 g per litre every week.'))
      .toMatch(/FarmLens does not provide chemical product names/)
    expect(sanitizeChemicalAdviceText('Rotate crops and irrigate at the plant base.'))
      .toBe('Rotate crops and irrigate at the plant base.')
  })
})
