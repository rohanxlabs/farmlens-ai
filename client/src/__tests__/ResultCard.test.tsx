import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ResultCard from '../components/ResultCard'
import type { AnalysisResult } from '../components/ResultCard'

const base: AnalysisResult = {
  disease: 'Candidate: Early Blight',
  confidence: 68,
  severity: 'Medium',
  affectedArea: '20%',
  treatment: { pesticide: 'Chemical recommendations are not provided by FarmLens.', dosage: 'N/A', schedule: 'N/A' },
  description: 'Visible leaf spots.',
  managementAdvice: ['Irrigate at the base of the plant.'],
  sources: ['tomato_early_blight_treatment.md'],
}

describe('ResultCard', () => {
  it('shows candidate status, non-chemical guidance, and its source', () => {
    render(<ResultCard result={base} />)
    expect(screen.getByText('⚠ Candidate diagnosis')).toBeInTheDocument()
    expect(screen.getByText('Non-chemical management information')).toBeInTheDocument()
    expect(screen.getByText('Irrigate at the base of the plant.')).toBeInTheDocument()
    expect(screen.getByText('tomato_early_blight_treatment.md')).toBeInTheDocument()
    expect(screen.queryByText('Treatment plan')).not.toBeInTheDocument()
  })

  it('shows a dedicated non-crop state without a disease confidence score', () => {
    render(<ResultCard result={{ ...base, disease: 'Not a crop image', confidence: 0 }} />)
    expect(screen.getByText('Image not recognized as a crop')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByText('Candidate diagnosis')).not.toBeInTheDocument()
  })
})
