/**
 * evalVision.ts — FarmLens vision-pipeline evaluation harness
 *
 * Usage (from server/):
 *   npm run eval:vision [-- --runs=N]
 *
 * Reads server/eval/manifest.json, runs uncached analyzeImage calls N times
 * per entry, then prints a summary and writes reproducibility metadata and
 * results to server/eval/results/.
 */

import 'dotenv/config'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import { analyzeImage } from '../services/openrouter'
import { DISEASE_ANALYSIS_PROMPT_VERSION } from '../prompts/diseaseAnalysis'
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
  diseaseAliases?: string[]
  labelSource?: string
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
  runId: string
  imageSha256: string
  promptVersion?: string
  diseaseMatch?: boolean
  severityMatch?: boolean
  combinedMatch?: boolean
}

interface EntryResult {
  filename: string
  expectedDisease: string
  expectedSeverity: string
  status: 'ok' | 'partial_failed' | 'missing_file' | 'all_failed'
  runs: RunResult[]
  majorityDisease?: string
  majoritySeverity?: string
  allRunsAgree?: boolean
  imageSha256?: string
  labelSource?: string | null
  diseaseMatch?: boolean
  severityMatch?: boolean
  combinedMatch?: boolean
}

interface FullResults {
  timestamp: string
  runsPerImage: number
  dataset: { manifestSha256: string; imageHashes: Record<string, string> }
  config: {
    cacheBypass: true
    configuredPrimaryModel: string | null
    promptVersion: string
  }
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

function normalize(value: string): string {
  return value.toLowerCase().trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
}

function diseaseMatches(actual: string, expected: string, aliases: string[] = []): boolean {
  const accepted = [expected, ...aliases].map(normalize)
  return accepted.includes(normalize(actual))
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
  const imageSha256 = crypto.createHash('sha256').update(imageBuffer).digest('hex')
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
    const runId = crypto.randomUUID()
    let modelCall: { model: string; latencyMs: number; promptVersion: string } | undefined
    try {
      const result = await analyzeImage(imageBuffer, mimeType, evalUserId, {
        bypassCache: true,
        onModelCall: call => { modelCall = call },
      })
      const diseaseMatch = diseaseMatches(result.disease, entry.expectedDisease, entry.diseaseAliases)
      const severityMatch = normalize(result.severity) === normalize(entry.expectedSeverity)
      runResults.push({
        runIndex: i + 1,
        success: true,
        disease: result.disease,
        severity: result.severity,
        confidence: result.confidence,
        model: modelCall?.model,
        latencyMs: modelCall?.latencyMs,
        promptVersion: modelCall?.promptVersion,
        runId,
        imageSha256,
        diseaseMatch,
        severityMatch,
        combinedMatch: diseaseMatch && severityMatch,
      })
    } catch (err: unknown) {
      runResults.push({
        runIndex: i + 1,
        success: false,
        error: (err as Error).message,
        model: modelCall?.model,
        latencyMs: modelCall?.latencyMs,
        promptVersion: modelCall?.promptVersion,
        runId,
        imageSha256,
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
      imageSha256,
      labelSource: entry.labelSource ?? null,
    }
  }

  const diseases = successfulRuns.map(r => r.disease!)
  const severities = successfulRuns.map(r => r.severity!)
  const majorityDisease = majorityVote(diseases)
  const majoritySeverity = majorityVote(severities)

  const diseaseMatch = diseaseMatches(majorityDisease ?? '', entry.expectedDisease, entry.diseaseAliases)
  const severityMatch = normalize(majoritySeverity ?? '') === normalize(entry.expectedSeverity)
  const combinedMatch = diseaseMatch && severityMatch

  const allRunsAgree = successfulRuns.length === runs && allAgree(diseases) && allAgree(severities)

  return {
    filename: entry.filename,
    expectedDisease: entry.expectedDisease,
    expectedSeverity: entry.expectedSeverity,
    status: successfulRuns.length === runs ? 'ok' : 'partial_failed',
    runs: runResults,
    majorityDisease,
    majoritySeverity,
    diseaseMatch,
    severityMatch,
    combinedMatch,
    allRunsAgree,
    imageSha256,
    labelSource: entry.labelSource ?? null,
  }
}

// ── Report: console summary ────────────────────────────────────────────────────

function printSummary(results: FullResults): void {
  const entries = results.entries
  const scoredEntries = entries.filter(e => e.status === 'ok' || e.status === 'partial_failed')

  console.log('\n' + '═'.repeat(60))
  console.log('  FarmLens Vision Eval — Summary')
  console.log('  ' + new Date(results.timestamp).toLocaleString())
  console.log('  Runs per image: ' + results.runsPerImage)
  console.log('═'.repeat(60))

  // ── Accuracy ──────────────────────────────────────────────────────────────
  const percent = (count: number) => scoredEntries.length > 0
    ? `${((count / scoredEntries.length) * 100).toFixed(1)}% (${count}/${scoredEntries.length})`
    : 'N/A (0 scored entries)'
  console.log(`\nDisease match      : ${percent(scoredEntries.filter(e => e.diseaseMatch).length)}`)
  console.log(`Severity match     : ${percent(scoredEntries.filter(e => e.severityMatch).length)}`)
  console.log(`Combined match     : ${percent(scoredEntries.filter(e => e.combinedMatch).length)}`)

  // ── Consistency ───────────────────────────────────────────────────────────
  const completeEntries = entries.filter(e => e.status === 'ok')
  const consistentEntries = completeEntries.filter(e => e.allRunsAgree)
  const consistencyPct =
    completeEntries.length > 0
      ? ((consistentEntries.length / completeEntries.length) * 100).toFixed(1)
      : 'N/A'
  console.log(`Overall consistency: ${consistencyPct}%  (${consistentEntries.length}/${completeEntries.length} complete entries agreed across all ${results.runsPerImage} runs)`)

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
    e => e.status !== 'ok' || !e.combinedMatch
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
        console.log(`  [${e.status === 'partial_failed' ? 'PARTIAL FAILURE' : 'LABEL MISMATCH'}] ${e.filename}`)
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
      const matchStr = result.combinedMatch ? '✓ match' : '✗ mismatch'
      const agreeStr = result.allRunsAgree ? 'consistent' : 'inconsistent'
      console.log(`${matchStr}, ${agreeStr}`)
    }
  }

  const manifestBytes = fs.readFileSync(MANIFEST_PATH)
  const primaryModel = process.env.OPENROUTER_PAID_MODEL || process.env.OPENROUTER_VISION_MODEL || null
  const imageHashes = Object.fromEntries(
    entryResults.filter(entry => entry.imageSha256).map(entry => [entry.filename, entry.imageSha256!])
  )
  const fullResults: FullResults = {
    timestamp,
    runsPerImage: runs,
    dataset: {
      manifestSha256: crypto.createHash('sha256').update(manifestBytes).digest('hex'),
      imageHashes,
    },
    config: {
      cacheBypass: true,
      configuredPrimaryModel: primaryModel,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
    },
    entries: entryResults,
  }
  printSummary(fullResults)
  writeResults(fullResults)

  await pool.end()
}

main().catch(err => {
  console.error('Eval harness error:', err)
  pool.end().finally(() => process.exit(1))
})
