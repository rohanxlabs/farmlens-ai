/**
 * Tests for server/services/retrieval.ts
 *
 * Strategy: mock axios (embedding API) and mock the pg pool (vector search).
 * This lets us test:
 *   1. embedText() calls the correct endpoint and returns the vector.
 *   2. retrieveRelevant() embeds the query and runs a pgvector similarity query.
 *   3. retrieveRelevant() returns an empty array and does not throw when the
 *      embedding call fails.
 *   4. retrieveRelevant() returns an empty array and does not throw when the
 *      pgvector query fails (e.g. extension not yet enabled).
 */

// ── Mocks (must be before imports) ────────────────────────────────────────────

jest.mock('axios')
jest.mock('../db/pool')
jest.mock('../services/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}))

import axios from 'axios'
import { pool } from '../db/pool'

const mockPost = axios.post as jest.MockedFunction<typeof axios.post>
const mockQuery = pool.query as jest.MockedFunction<typeof pool.query>

// aiCallLogger uses pool.query too; make it a no-op
jest.mock('../services/aiCallLogger', () => ({
  logAiCall: jest.fn(),
}))

import { embedText, retrieveRelevant, EMBEDDING_MODEL } from '../services/retrieval'

// ── Fixtures ──────────────────────────────────────────────────────────────────

// A realistic 1536-dim zero vector (embedding API response)
const FAKE_VECTOR = new Array(1536).fill(0.01)

function fakeEmbeddingResponse(vector = FAKE_VECTOR) {
  return {
    data: { data: [{ embedding: vector }] },
  }
}

// ── embedText ─────────────────────────────────────────────────────────────────

describe('embedText', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-api-key'
  })

  it('calls the OpenRouter embeddings endpoint with the correct model and input', async () => {
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse())

    await embedText('tomato early blight treatment', 'user-1')

    expect(mockPost).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/embeddings',
      expect.objectContaining({
        model: EMBEDDING_MODEL,
        input: 'tomato early blight treatment',
      }),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-api-key' }),
      })
    )
  })

  it('returns the embedding vector from the response', async () => {
    const vector = new Array(1536).fill(0.5)
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse(vector))

    const result = await embedText('some query')
    expect(result).toHaveLength(1536)
    expect(result[0]).toBe(0.5)
  })

  it('throws when OPENROUTER_API_KEY is not set', async () => {
    delete process.env.OPENROUTER_API_KEY
    await expect(embedText('query')).rejects.toThrow('OPENROUTER_API_KEY')
    // Restore
    process.env.OPENROUTER_API_KEY = 'test-api-key'
  })

  it('propagates axios errors', async () => {
    mockPost.mockRejectedValueOnce(new Error('Network timeout'))
    await expect(embedText('query', 'user-1')).rejects.toThrow('Network timeout')
  })
})

// ── retrieveRelevant ──────────────────────────────────────────────────────────

describe('retrieveRelevant', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-api-key'
  })

  it('returns chunks from the database with the correct shape', async () => {
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse())
    ;(mockQuery as jest.Mock).mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          source_file: 'tomato_early_blight_treatment.md',
          chunk_index: 0,
          content: 'Early blight is caused by Alternaria solani...',
          similarity: 0.92,
        },
        {
          id: 2,
          source_file: 'leaf_spot_diseases_general.md',
          chunk_index: 1,
          content: 'Leaf spot diseases require fungicide applications...',
          similarity: 0.81,
        },
      ],
    })

    const results = await retrieveRelevant('tomato early blight treatment', 3, 'user-1')

    expect(results).toHaveLength(2)
    expect(results[0].source_file).toBe('tomato_early_blight_treatment.md')
    expect(results[0].similarity).toBeCloseTo(0.92, 2)
    expect(results[1].source_file).toBe('leaf_spot_diseases_general.md')
  })

  it('passes the correct embedding vector to the SQL query', async () => {
    const vector = new Array(1536).fill(0.123)
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse(vector))
    ;(mockQuery as jest.Mock).mockResolvedValueOnce({ rows: [] })

    await retrieveRelevant('wheat rust', 3)

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('knowledge_chunks'),
      expect.arrayContaining([
        expect.stringMatching(/^\[0\.123,/),  // vector literal starts with [0.123
        3,                                     // k
      ])
    )
  })

  it('returns an empty array (not throws) when the embedding call fails', async () => {
    mockPost.mockRejectedValueOnce(new Error('API rate limit'))

    const results = await retrieveRelevant('any query', 3, 'user-1')
    expect(results).toEqual([])
  })

  it('returns an empty array (not throws) when the pgvector query fails', async () => {
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse())
    ;(mockQuery as jest.Mock).mockRejectedValueOnce(
      new Error('relation "knowledge_chunks" does not exist')
    )

    const results = await retrieveRelevant('any query', 3, 'user-1')
    expect(results).toEqual([])
  })

  it('returns an empty array when the table has no matching rows', async () => {
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse())
    ;(mockQuery as jest.Mock).mockResolvedValueOnce({ rows: [] })

    const results = await retrieveRelevant('very obscure query no match', 3)
    expect(results).toEqual([])
  })

  it('respects the k parameter (passes it to the LIMIT clause)', async () => {
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse())
    ;(mockQuery as jest.Mock).mockResolvedValueOnce({ rows: [] })

    await retrieveRelevant('test', 5, 'user-1')

    const callArgs = (mockQuery as jest.Mock).mock.calls[0]
    expect(callArgs[1]).toContain(5)  // k=5 in the params array
  })
})

// ── Ingest-and-retrieve round-trip (integration hint) ────────────────────────
//
// A full ingest → retrieve round-trip is done via the ingest:knowledge script
// against the real Neon DB. The test below is the unit-level equivalent:
// it verifies that a "known doc" upserted into the mock DB is returned when
// queried with a similar embedding.

describe('retrieveRelevant — known-doc round-trip (mocked)', () => {
  it('returns the most similar chunk for a query about tomato blight', async () => {
    process.env.OPENROUTER_API_KEY = 'test-api-key'

    // Use a near-identical vector for query and stored chunk to simulate cosine ≈ 1
    const queryVector = new Array(1536).fill(0.01)
    queryVector[0] = 0.99  // slight bias
    mockPost.mockResolvedValueOnce(fakeEmbeddingResponse(queryVector))

    ;(mockQuery as jest.Mock).mockResolvedValueOnce({
      rows: [
        {
          id: 42,
          source_file: 'tomato_early_blight_treatment.md',
          chunk_index: 0,
          content: 'Early blight of tomato is caused by Alternaria solani. Mancozeb 75WP at 2.5g per litre every 7 days.',
          similarity: 0.97,
        },
      ],
    })

    const results = await retrieveRelevant('tomato early blight fungicide', 3, 'user-1')

    expect(results.length).toBeGreaterThanOrEqual(1)
    const top = results[0]
    expect(top.source_file).toBe('tomato_early_blight_treatment.md')
    expect(top.similarity).toBeGreaterThan(0.90)
    expect(top.content).toContain('Alternaria solani')
  })
})
