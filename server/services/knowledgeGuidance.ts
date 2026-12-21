import type { KnowledgeChunk } from './retrieval'

export interface NonChemicalEvidence {
  advice: string[]
  sources: string[]
  sourceAdvice: Record<string, string[]>
}

const UNSUPPORTED_CHEMICAL_CONTENT = /pesticide|fungicide|insecticide|herbicide|chemical|spray|active ingredient|dosage|\bdose\b|pre-harvest|re-entry|\bPHI\b|\b\d+(?:\.\d+)?\s*(?:g|ml|kg|l)\s*(?:\/|per)\s*(?:l|litre|liter|ha|acre)\b/i

/** Keep concise bullet guidance that does not contain chemical application content. */
export function extractNonChemicalEvidence(chunks: KnowledgeChunk[]): NonChemicalEvidence {
  const advice: string[] = []
  const sources = new Set<string>()
  const sourceAdvice: Record<string, string[]> = {}

  for (const chunk of chunks) {
    const lines = chunk.content
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => /^[-*+]\s+/.test(line))
      .map(line => line.replace(/^[-*+]\s+/, '').replace(/\*\*/g, '').trim())

    const chunkAdvice: string[] = []
    for (const line of lines) {
      if (line.length < 20 || UNSUPPORTED_CHEMICAL_CONTENT.test(line)) continue
      if (!advice.includes(line)) advice.push(line)
      if (!chunkAdvice.includes(line)) chunkAdvice.push(line)
      if (advice.length >= 5) break
    }
    if (chunkAdvice.length > 0) {
      sources.add(chunk.source_file)
      sourceAdvice[chunk.source_file] = [...new Set([...(sourceAdvice[chunk.source_file] ?? []), ...chunkAdvice])]
    }
    if (advice.length >= 5) break
  }

  return { advice, sources: [...sources], sourceAdvice }
}
