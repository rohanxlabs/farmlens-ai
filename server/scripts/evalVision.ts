/**
 * evalVision.ts — FarmLens vision-pipeline evaluation harness
 *
 * Usage (from server/):
 *   npm run eval:vision [-- --runs=N]
 *
 * Reads server/eval/manifest.json, runs analyzeImage N times per entry,
 * queries ai_calls for the serving model/latency after each call, then
 * prints a summary report and writes full results to server/eval/results/.
 */

import 'dotenv/config'
import * as fs from 'fs'
import * as path from 'path'
import { analyzeImage } from '../services/openrouter'
import { pool } from '../db/pool'
import { findUserByEmail, createUser } from '../services/userRepository'
import { hashPassword } from '../services/password'

// ── Constants ─────────────────────────────────────────────────────────────────

const EVAL_USER_EMAIL = 'eval@farmlens.internal'
const EVAL_USER_PASSWORD = 'eval-harness-internal-do-not-use'

const MANIFEST_PATH = path.resolve(__dirname, '../eval/manifest.json')
const IMAGES_DIR = path.resolve(__dirname, '../eval/images')
const RESULTS_DIR = path.resolve(__dirname, '../eval/results')

// ── Types ─────────────────────────────────────────────────────────────────────

interface ManifestEntry {
  filename: string
  expectedDisease: string
  expectedSeverity: string
}

interface RunResult {
  runIndex: number
  success: boolean
  disease?: string
  severity?: string
  confidence?: number
  model?: string
  latencyMs?: number
  error?: string
}

interface EntryResult {
  filename: string
  expectedDisease: string
  expectedSeverity: string
  status: 'ok' | 'missing_file' | 'all_failed'
  runs: RunResult[]
  majorityDisease?: string
  majoritySeverity?: string
  diseaseMatch?: boolean
  severityMatch?: boolean
  allRunsAgree?: boolean
}

interface FullResults {
  timestamp: string
  runsPerImage: number
  entries: EntryResult[]
}

// ── CLI argument parsing ───────────────────────────────────────────────────────

function parseArgs(): { runs: number } {
  const runsArg = process.argv.find(a => a.startsWith('--runs='))
  const runs = runsArg ? parseInt(runsArg.split('=')[1], 10) : 3
  if (isNaN(runs) || runs < 1) {
    console.error('--runs must be a positive integer')
    process.exit(1)
  }
  return { runs }
}

// ── Eval user: create once, reuse on subsequent runs ─────────────────────────

async function getOrCreateEvalUser(): Promise<string> {
  const existing = await findUserByEmail(EVAL_USER_EMAIL)
  if (existing) {
    return existing.id
  }
  const passwordHash = await hashPassword(EVAL_USER_PASSWORD)
  const created = await createUser(EVAL_USER_EMAIL, passwordHash)
  console.log(`  ✓ Created eval user (id: ${created.id})`)
  return created.id
}

// ── Fetch the latest ai_calls row for a user (written by analyzeImage) ───────

async function getLatestAiCall(
  userId: string,
  afterMs: number
): Promise<{ model: string; latency_ms: number } | null> {
  // We query for the most recent successful row created after `afterMs`.
  // There may be intermediate failed rows (repair attempts) — we want the
  // final successful one that corresponds to the analyzeImage return value.
  // If analyzeImage threw, there is no success row; fall back to any row.
  const { rows } = await pool.query<{ model: string; latency_ms: number }>(
    `SELECT model, latency_ms
     FROM ai_calls
     WHERE user_id = $1
       AND created_at >= to_timestamp($2 / 1000.0)
     ORDER BY id DESC
     LIMIT 1`,
    [userId, afterMs]
  )
  return rows[0] ?? null
}

// ── Majority vote across N run strings ───────────────────────────────────────

function majorityVote(values: string[]): string | undefined {
  if (values.length === 0) return undefined
  const counts = new Map<string, number>()
  for (const v of values) {
    const key = v.toLowerCase().trim()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  let best: string | undefined
  let bestCount = 0
  for (const [key, count] of counts) {
    if (count > bestCount) {
      best = key
      bestCount = count
    }
  }
  return best
}

function allAgree(values: string[]): boolean {
  if (values.length <= 1) return true
  const first = values[0].toLowerCase().trim()
  return values.every(v => v.toLowerCase().trim() === first)
}

// ── Core: run one manifest entry ──────────────────────────────────────────────

async function runEntry(
  entry: ManifestEntry,
  evalUserId: string,
  runs: number
): Promise<EntryResult> {
  const imagePath = path.join(IMAGES_DIR, entry.filename)

  if (!fs.existsSync(imagePath)) {
    return {
      filename: entry.filename,
      expectedDisease: entry.expectedDisease,
      expectedSeverity: entry.expectedSeverity,
      status: 'missing_file',
      runs: [],
    }
  }

  const imageBuffer = fs.readFileSync(imagePath)
  const ext = path.extname(entry.filename).toLowerCase()
  const mimeMap: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  }
  const mimeType = mimeMap[ext] ?? 'image/jpeg'

  const runResults: RunResult[] = []

  for (let i = 0; i < runs; i++) {
    const callStart = Date.now()
    try {
      const result = await analyzeImage(imageBuffer, mimeType, evalUserId)
      // Give aiCallLogger a moment to flush the fire-and-forget INSERT
      await new Promise(r => setTimeout(r, 200))
      const aiCall = await getLatestAiCall(evalUserId, callStart)
      runResults.push({
        runIndex: i + 1,
        success: true,
        disease: result.disease,
        severity: result.severity,
        confidence: result.confidence,
        model: aiCall?.model,
        latencyMs: aiCall?.latency_ms,
      })
    } catch (err: unknown) {
      runResults.push({
        runIndex: i + 1,
        success: false,
        error: (err as Error).message,
      })
    }
  }

  const successfulRuns = runResults.filter(r => r.success)
  if (successfulRuns.length === 0) {
    return {
      filename: entry.filename,
      expectedDisease: entry.expectedDisease,
      expectedSeverity: entry.expectedSeverity,
      status: 'all_failed',
      runs: runResults,
    }
  }

  const diseases = successfulRuns.map(r => r.disease!)
  const severities = successfulRuns.map(r => r.severity!)
  const majorityDisease = majorityVote(diseases)
  const majoritySeverity = majorityVote(severities)

  const diseaseMatch =
    majorityDisease?.toLowerCase().trim() ===
    entry.expectedDisease.toLowerCase().trim()
  const severityMatch =
    majoritySeverity?.toLowerCase().trim() ===
    entry.expectedSeverity.toLowerCase().trim()

  const allRunsAgree = allAgree(diseases) && allAgree(severities)

  return {
    filename: entry.filename,
    expectedDisease: entry.expectedDisease,
    expectedSeverity: entry.expectedSeverity,
    status: 'ok',
    runs: runResults,
    majorityDisease,
    majoritySeverity,
    diseaseMatch,
    severityMatch,
    allRunsAgree,
  }
}

// ── Report: console summary ────────────────────────────────────────────────────

function printSummary(results: FullResults): void {
  const entries = results.entries
  const okEntries = entries.filter(e => e.status === 'ok')

  console.log('\n' + '═'.repeat(60))
  console.log('  FarmLens Vision Eval — Summary')
  console.log('  ' + new Date(results.timestamp).toLocaleString())
  console.log('  Runs per image: ' + results.runsPerImage)
  console.log('═'.repeat(60))

  // ── Accuracy ──────────────────────────────────────────────────────────────
  const accurateEntries = okEntries.filter(e => e.diseaseMatch && e.severityMatch)
  const accuracyPct =
    okEntries.length > 0
      ? ((accurateEntries.length / okEntries.length) * 100).toFixed(1)
      : 'N/A'
  console.log(`\nOverall accuracy   : ${accuracyPct}%  (${accurateEntries.length}/${okEntries.length} entries matched expected label)`)

  // ── Consistency ───────────────────────────────────────────────────────────
  const consistentEntries = okEntries.filter(e => e.allRunsAgree)
  const consistencyPct =
    okEntries.length > 0
      ? ((consistentEntries.length / okEntries.length) * 100).toFixed(1)
      : 'N/A'
  console.log(`Overall consistency: ${consistencyPct}%  (${consistentEntries.length}/${okEntries.length} entries agreed across all ${results.runsPerImage} runs)`)

  // ── Per-model breakdown ───────────────────────────────────────────────────
  const modelStats = new Map<string, { count: number; totalLatency: number }>()
  for (const entry of entries) {
    for (const run of entry.runs) {
      if (run.success && run.model) {
        const key = run.model
        const existing = modelStats.get(key) ?? { count: 0, totalLatency: 0 }
        modelStats.set(key, {
          count: existing.count + 1,
          totalLatency: existing.totalLatency + (run.latencyMs ?? 0),
        })
      }
    }
  }
  if (modelStats.size > 0) {
    console.log('\nPer-model breakdown:')
    for (const [model, stats] of modelStats) {
      const avgLatency = (stats.totalLatency / stats.count).toFixed(0)
      console.log(`  ${model}`)
      console.log(`    served: ${stats.count} call(s)  avg latency: ${avgLatency}ms`)
    }
  }

  // ── Failures ──────────────────────────────────────────────────────────────
  const failures = entries.filter(
    e => e.status !== 'ok' || !e.diseaseMatch || !e.severityMatch
  )
  if (failures.length > 0) {
    console.log('\nFailures / mismatches:')
    for (const e of failures) {
      if (e.status === 'missing_file') {
        console.log(`  [MISSING FILE] ${e.filename}`)
        console.log(`    → File not found in eval/images/ — add it and re-run`)
      } else if (e.status === 'all_failed') {
        console.log(`  [ALL RUNS FAILED] ${e.filename}`)
        for (const r of e.runs) {
          console.log(`    run ${r.runIndex}: ${r.error}`)
        }
      } else {
        console.log(`  [LABEL MISMATCH] ${e.filename}`)
        console.log(
          `    expected disease="${e.expectedDisease}" severity="${e.expectedSeverity}"`
        )
        console.log(
          `    got     disease="${e.majorityDisease}" severity="${e.majoritySeverity}"`
        )
        for (const r of e.runs) {
          if (r.success) {
            console.log(
              `    run ${r.runIndex}: disease="${r.disease}" severity="${r.severity}" conf=${r.confidence} model="${r.model}" ${r.latencyMs}ms`
            )
          } else {
            console.log(`    run ${r.runIndex}: ERROR — ${r.error}`)
          }
        }
      }
    }
  } else {
    console.log('\n✅ All entries matched expected labels.')
  }

  console.log('\n' + '═'.repeat(60) + '\n')
}

// ── Write results JSON ─────────────────────────────────────────────────────────

function writeResults(results: FullResults): void {
  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true })
  }
  const safeTs = results.timestamp.replace(/[:.]/g, '-')
  const outPath = path.join(RESULTS_DIR, `${safeTs}.json`)
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2))
  console.log(`  Full results written to: eval/results/${path.basename(outPath)}`)
}

// ── Entry point ───────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { runs } = parseArgs()

  // Load manifest
  let manifest: ManifestEntry[]
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    } catch (err: unknown) {
      console.error(`Could not read manifest.json: ${(err as Error).message}`)
      process.exit(1)
    }

  if (!Array.isArray(manifest) || manifest.length === 0) {
    console.log('No labeled images in manifest yet — see server/eval/README.md')
    process.exit(0)
  }

  console.log(`\nFarmLens Vision Eval — ${manifest.length} image(s), ${runs} run(s) each`)

  // Ensure eval user exists (idempotent)
  const evalUserId = await getOrCreateEvalUser()
  console.log(`  Eval user: ${EVAL_USER_EMAIL} (id: ${evalUserId})`)

  const timestamp = new Date().toISOString()
  const entryResults: EntryResult[] = []

  for (let i = 0; i < manifest.length; i++) {
    const entry = manifest[i]
    process.stdout.write(`  [${i + 1}/${manifest.length}] ${entry.filename} ... `)
    const result = await runEntry(entry, evalUserId, runs)
    entryResults.push(result)

    if (result.status === 'missing_file') {
      console.log('MISSING FILE')
    } else if (result.status === 'all_failed') {
      console.log('ALL RUNS FAILED')
    } else {
      const matchStr = result.diseaseMatch && result.severityMatch ? '✓ match' : '✗ mismatch'
      const agreeStr = result.allRunsAgree ? 'consistent' : 'inconsistent'
      console.log(`${matchStr}, ${agreeStr}`)
    }
  }

  const fullResults: FullResults = { timestamp, runsPerImage: runs, entries: entryResults }
  printSummary(fullResults)
  writeResults(fullResults)

  await pool.end()
}

main().catch(err => {
  console.error('Eval harness error:', err)
  pool.end().finally(() => process.exit(1))
})
