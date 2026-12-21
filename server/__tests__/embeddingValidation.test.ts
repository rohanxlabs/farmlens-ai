import { validateEmbeddingVector } from '../services/embeddingValidation'

describe('validateEmbeddingVector', () => {
  it('accepts a vector with 1536 finite numeric dimensions', () => {
    const vector = Array.from({ length: 1536 }, (_, index) => index / 1536)
    expect(validateEmbeddingVector(vector)).toBe(vector)
  })

  it('rejects missing, wrong-sized, or non-finite embedding values', () => {
    expect(() => validateEmbeddingVector(undefined)).toThrow(/1536 finite numeric dimensions/)
    expect(() => validateEmbeddingVector([0, 1])).toThrow(/1536 finite numeric dimensions/)
    expect(() => validateEmbeddingVector([...Array(1535).fill(0), Number.NaN])).toThrow(/1536 finite numeric dimensions/)
  })
})
