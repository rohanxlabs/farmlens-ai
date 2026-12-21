import { extractNonChemicalEvidence } from '../services/knowledgeGuidance'

describe('extractNonChemicalEvidence', () => {
  it('keeps cultural guidance, removes chemical application lines, and maps source citations', () => {
    const result = extractNonChemicalEvidence([{
      id: 1,
      source_file: 'crop_management.md',
      chunk_index: 0,
      content: [
        '- Rotate crops for two to three seasons.',
        '- Irrigate at the base of the plant rather than overhead.',
        '- Mancozeb 75 WP at 2 g per litre every seven days.',
      ].join('\n'),
      similarity: 0.9,
    }])

    expect(result.advice).toEqual([
      'Rotate crops for two to three seasons.',
      'Irrigate at the base of the plant rather than overhead.',
    ])
    expect(result.sources).toEqual(['crop_management.md'])
    expect(result.sourceAdvice).toEqual({
      'crop_management.md': result.advice,
    })
  })

  it('returns no source citation when all retrieved lines contain chemical advice', () => {
    const result = extractNonChemicalEvidence([{
      id: 2,
      source_file: 'chemical_table.md',
      chunk_index: 0,
      content: '- Apply fungicide at 2 ml per litre every seven days.',
      similarity: 0.8,
    }])

    expect(result).toEqual({ advice: [], sources: [], sourceAdvice: {} })
  })
})
