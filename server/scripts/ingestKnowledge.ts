/**
 * ingestKnowledge.ts — Chunk, embed, and upsert the reference knowledge corpus.
 *
 * Usage (from server/):
 *   npm run ingest:knowledge
 *
 * Design:
 *   - Reads all .md files from server/data/knowledge/.
 *   - Splits each file into ~300-token chunks with a 50-token overlap so
 *     context is not lost at chunk boundaries.
 *   - Generates a 1536-dim embedding for each chunk via OpenRouter
 *     (text-embedding-3-small).
 *   - Upserts into knowledge_chunks ON CONFLICT (source_file, chunk_index)
 *     DO UPDATE — re-running only overwrites chunks whose content changed,
 *     and leaves unchanged rows untouched.
 *
 * Idempotency: re-running after adding new docs adds only the new chunks.
 * Re-running after editing a doc replaces that doc's chunks.
 * Unchanged docs are skipped (content hash check before embedding call).
 *
 * Rate limiting: the script sleeps 200 ms between embedding calls to stay
 * within OpenRouter's free-tier rate limit. Remove the sleep if you are on
 * a paid plan.
 */

import 'dotenv/config'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import axios from 'axios'
import { pool } from '../db/pool'
import { runMigrations } from '../db/migrate'
import { EMBEDDING_MODEL } from '../services/retrieval'
import { validateEmbeddingVector } from '../services/embeddingValidation'

// ── Constants ─────────────────────────────────────────────────────────────────

const KNOWLEDGE_DIR = path.resolve(__dirname, '../data/knowledge')
const CHUNK_TARGET_TOKENS = 300   // approximate target chunk size in tokens
const CHUNK_OVERLAP_TOKENS = 50   // token overlap between consecutive chunks
const RATE_LIMIT_DELAY_MS = 200   // pause between embedding API calls

// ── Token estimation ──────────────────────────────────────────────────────────
// Rough heuristic: 1 token ≈ 4 characters of English text.
// Accurate enough for chunking decisions without importing a full tokenizer.

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// ── Chunker ───────────────────────────────────────────────────────────────────

/**
 * Splits `text` into overlapping chunks of approximately CHUNK_TARGET_TOKENS
 * tokens. Splits on paragraph boundaries first to keep semantic units together,
 * then splits long paragraphs on sentence boundaries.
 */
function chunkText(text: string): string[] {
  const overlapChars = CHUNK_OVERLAP_TOKENS * 4

  // Split on double newlines (paragraph boundaries)
  const paragraphs = text.split(/\n\n+/).map(p => p.trim()).filter(Boolean)

  const chunks: string[] = []
  let current = ''

  for (const para of paragraphs) {
    const candidate = current ? current + '\n\n' + para : para
    if (estimateTokens(candidate) <= CHUNK_TARGET_TOKENS) {
      current = candidate
    } else {
      // Flush current chunk
      if (current) {
        chunks.push(current.trim())
        // Start next chunk with overlap: take the last overlapChars of current
        const overlapText = current.slice(-overlapChars)
        current = overlapText + '\n\n' + para
      } else {
        // Single paragraph exceeds target — split by sentence
        const sentences = para.match(/[^.!?]+[.!?]+\s*/g) ?? [para]
        let sentBuffer = ''
        for (const sent of sentences) {
          const sentCandidate = sentBuffer + sent
          if (estimateTokens(sentCandidate) <= CHUNK_TARGET_TOKENS) {
            sentBuffer = sentCandidate
          } else {
            if (sentBuffer) chunks.push(sentBuffer.trim())
            sentBuffer = sent
          }
        }
        if (sentBuffer) current = sentBuffer
      }
    }
  }

  if (current.trim()) chunks.push(current.trim())
  return chunks.filter(c => c.length > 0)
}

// ── Content hash (for skip-if-unchanged logic) ────────────────────────────────

function hashContent(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 16)
}

// ── Embedding via OpenRouter ──────────────────────────────────────────────────

async function embedChunk(text: string, apiKey: string): Promise<number[]> {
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
  return validateEmbeddingVector(response.data.data?.[0]?.embedding)
}

// ── DB helpers ────────────────────────────────────────────────────────────────

interface ExistingChunk {
  chunk_index: number
  content_hash: string
}

async function getExistingChunks(sourceFile: string): Promise<ExistingChunk[]> {
  // content_hash is stored in the content field prefix: "SHA256:<hash>\n<actual content>"
  // We read the whole content and re-hash to detect changes.
  const { rows } = await pool.query<{ chunk_index: number; content: string }>(
    `SELECT chunk_index, content FROM knowledge_chunks WHERE source_file = $1`,
    [sourceFile]
  )
  return rows.map(r => ({
    chunk_index: r.chunk_index,
    content_hash: hashContent(r.content),
  }))
}

async function upsertChunk(
  sourceFile: string,
  chunkIndex: number,
  content: string,
  embedding: number[]
): Promise<void> {
  const pgVector = `[${embedding.join(',')}]`
  await pool.query(
    `INSERT INTO knowledge_chunks (source_file, chunk_index, content, embedding)
     VALUES ($1, $2, $3, $4::vector)
     ON CONFLICT (source_file, chunk_index)
     DO UPDATE SET content = EXCLUDED.content,
                   embedding = EXCLUDED.embedding,
                   created_at = NOW()`,
    [sourceFile, chunkIndex, content, pgVector]
  )
}

async function deleteStaleChunks(sourceFile: string, keepCount: number): Promise<void> {
  // Remove chunks beyond the current chunk count (e.g., doc got shorter)
  await pool.query(
    `DELETE FROM knowledge_chunks
     WHERE source_file = $1 AND chunk_index >= $2`,
    [sourceFile, keepCount]
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    console.error('❌ OPENROUTER_API_KEY not set in environment')
    process.exit(1)
  }

  // Ensure knowledge_chunks table exists (runs any pending migrations)
  await runMigrations()

  if (!fs.existsSync(KNOWLEDGE_DIR)) {
    console.error(`❌ Knowledge directory not found: ${KNOWLEDGE_DIR}`)
    process.exit(1)
  }

  const files = fs
    .readdirSync(KNOWLEDGE_DIR)
    .filter(f => f.endsWith('.md'))
    .sort()

  if (files.length === 0) {
    console.log('No .md files found in', KNOWLEDGE_DIR)
    process.exit(0)
  }

  console.log(`\nFarmLens Knowledge Ingestion`)
  console.log(`  Source directory : ${KNOWLEDGE_DIR}`)
  console.log(`  Files found      : ${files.length}`)
  console.log(`  Embedding model  : ${EMBEDDING_MODEL}`)
  console.log(`  Chunk target     : ~${CHUNK_TARGET_TOKENS} tokens`)
  console.log(`  Chunk overlap    : ~${CHUNK_OVERLAP_TOKENS} tokens\n`)

  let totalChunks = 0
  let skipped = 0
  let upserted = 0
  let failed = 0

  for (const filename of files) {
    const filePath = path.join(KNOWLEDGE_DIR, filename)
    const content = fs.readFileSync(filePath, 'utf8')
    const chunks = chunkText(content)

    process.stdout.write(`  ${filename} (${chunks.length} chunks) ... `)

    // Load existing hashes to detect unchanged chunks
    const existing = await getExistingChunks(filename)
    const existingMap = new Map(existing.map(e => [e.chunk_index, e.content_hash]))

    let fileUpserted = 0
    let fileFailed = 0

    for (let i = 0; i < chunks.length; i++) {
      totalChunks++
      const chunk = chunks[i]
      const chunkHash = hashContent(chunk)

      if (existingMap.get(i) === chunkHash) {
        // Chunk unchanged — skip embedding call
        skipped++
        continue
      }

      // New or changed chunk — embed and upsert
      try {
        const embedding = await embedChunk(chunk, apiKey)
        await upsertChunk(filename, i, chunk, embedding)
        fileUpserted++
        upserted++

        // Rate-limit pause between API calls
        if (i < chunks.length - 1) {
          await new Promise(r => setTimeout(r, RATE_LIMIT_DELAY_MS))
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        console.log(`\n    ⚠ chunk ${i} embedding failed: ${message}`)
        failed++
        fileFailed++
      }
    }

    // Keep prior tail rows if this file was only partly ingested.
    if (fileFailed === 0) {
      await deleteStaleChunks(filename, chunks.length)
    }

    console.log(fileFailed > 0
      ? `INCOMPLETE (${fileUpserted} upserted, ${fileFailed} failed)`
      : fileUpserted > 0 ? `✓ (${fileUpserted} upserted)` : `✓ (unchanged)`)
  }

  // Final count query
  const { rows } = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM knowledge_chunks WHERE embedding IS NOT NULL`
  )
  const rowCount = parseInt(rows[0].count, 10)

  console.log(`\n${'─'.repeat(50)}`)
  console.log(`  Total chunks processed : ${totalChunks}`)
  console.log(`  Upserted (new/changed) : ${upserted}`)
  console.log(`  Skipped (unchanged)    : ${skipped}`)
  console.log(`  Failed                 : ${failed}`)
  console.log(`  knowledge_chunks rows  : ${rowCount}`)
  console.log(`${'─'.repeat(50)}\n`)

  await pool.end()
  if (failed > 0) {
    process.exitCode = 1
  }
}

main().catch(err => {
  console.error('Ingestion error:', err)
  pool.end().finally(() => process.exit(1))
})
