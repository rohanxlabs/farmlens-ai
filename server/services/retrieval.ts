/**
 * server/services/retrieval.ts — pgvector-backed knowledge retrieval
 *
 * Provides a single public function, retrieveRelevant(), that:
 *   1. Embeds the query string using the OpenAI text-embedding-3-small model
 *      via the OpenRouter embeddings endpoint.
 *   2. Runs a cosine-similarity search against the knowledge_chunks table
 *      using pgvector's <=> operator.
 *   3. Returns the top-k chunks with their source_file for citation.
 *
 * The embedding model produces 1536-dimensional vectors, matching the
 * vector(1536) column type in knowledge_chunks.
 */

import axios from 'axios'
import { pool } from '../db/pool'
import { logAiCall } from './aiCallLogger'
import logger from './logger'

// ── Constants ─────────────────────────────────────────────────────────────────

export const EMBEDDING_MODEL = 'openai/text-embedding-3-small'
export const RETRIEVAL_PROMPT_VERSION = 'retrieval-v1'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface KnowledgeChunk {
  id: number
  source_file: string
  chunk_index: number
  content: string
  similarity: number
}

// ── Embedding ─────────────────────────────────────────────────────────────────

/**
 * Calls OpenRouter's embeddings endpoint for text-embedding-3-small.
 * Returns a 1536-dimensional vector.
 */
export async function embedText(text: string, userId?: string): Promise<number[]> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error('OPENROUTER_API_KEY not configured')

  const t0 = Date.now()
  try {
    const response = await axios.post(
      'https://openrouter.ai/api/v1/embeddings',
      { model: EMBEDDING_MODEL, input: text },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 30_000,
      }
    )
    const vector: number[] = response.data.data[0].embedding
    logAiCall({
      userId,
      callType: 'embedding',
      model: EMBEDDING_MODEL,
      promptVersion: RETRIEVAL_PROMPT_VERSION,
      success: true,
      latencyMs: Date.now() - t0,
    })
    return vector
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logAiCall({
      userId,
      callType: 'embedding',
      model: EMBEDDING_MODEL,
      promptVersion: RETRIEVAL_PROMPT_VERSION,
      success: false,
      latencyMs: Date.now() - t0,
      errorMessage: message,
    })
    throw err
  }
}

// ── Retrieval ─────────────────────────────────────────────────────────────────

/**
 * Retrieves the top-k knowledge chunks most similar to `query` using
 * cosine similarity via pgvector's <=> operator.
 *
 * Returns an empty array if retrieval fails (e.g. table not yet populated,
 * pgvector extension not installed) so callers degrade gracefully.
 */
export async function retrieveRelevant(
  query: string,
  k = 3,
  userId?: string
): Promise<KnowledgeChunk[]> {
  let vector: number[]
  try {
    vector = await embedText(query, userId)
  } catch (err) {
    logger.warn({ err }, 'Retrieval: embedding call failed — returning no chunks')
    return []
  }

  // pgvector expects the vector as a literal string: '[0.1,0.2,...]'
  const pgVector = `[${vector.join(',')}]`

  try {
    const { rows } = await pool.query<KnowledgeChunk>(
      `SELECT
         id,
         source_file,
         chunk_index,
         content,
         1 - (embedding <=> $1::vector) AS similarity
       FROM knowledge_chunks
       WHERE embedding IS NOT NULL
       ORDER BY embedding <=> $1::vector
       LIMIT $2`,
      [pgVector, k]
    )
    return rows
  } catch (err) {
    logger.warn({ err }, 'Retrieval: pgvector query failed — returning no chunks')
    return []
  }
}
