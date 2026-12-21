export function validateEmbeddingVector(value: unknown): number[] {
  if (
    !Array.isArray(value) ||
    value.length !== 1536 ||
    value.some(dimension => typeof dimension !== 'number' || !Number.isFinite(dimension))
  ) {
    throw new Error('Embedding response did not contain 1536 finite numeric dimensions')
  }
  return value
}
