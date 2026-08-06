import Groq from 'groq-sdk'
import { analyzeImage as analyzeImageOpenRouter } from './openrouter'

function getClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured in environment variables')
  }
  return new Groq({ apiKey })
}

// ── Chat ─────────────────────────────────────────────────────────────────────

export type ChatMessage = {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export async function chatCompletion(messages: ChatMessage[]): Promise<string> {
  const groq = getClient()
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile',
    messages,
    max_tokens: 300
  })
  return completion.choices[0]?.message?.content || 'Sorry, I could not generate a response.'
}

// ── Vision / Crop Analysis — delegated to OpenRouter ─────────────────────────

export interface DiseaseAnalysis {
  disease: string
  confidence: number
  severity: string
  affectedArea: string
  treatment: {
    pesticide: string
    dosage: string
    schedule: string
  }
  description: string
}

// Re-export so callers keep the same import surface
export { analyzeImageOpenRouter as analyzeImage }
