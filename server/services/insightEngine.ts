/**
 * Insight Engine — deterministic rule-based insight generator.
 *
 * Design: Insights are triggered deterministically for traceability and cost
 * control; narration is LLM-generated for natural language quality.
 *
 * Each rule produces a structured `Insight` object containing the exact
 * threshold values and raw metrics that caused it to fire (`ruleTriggered`).
 * This field is kept in the persisted record for debugging and audit purposes.
 * The `narrative` field is populated separately by insightNarrator.ts, which
 * calls an LLM with the structured trigger as grounding context so the model
 * cannot invent numbers — it can only restate and contextualise real values.
 * If the LLM call fails, `narrative` falls back to the static `message` string
 * already present here, so the feature never breaks for the end user.
 */
import type { WeatherData } from './weather'

// ── Types ─────────────────────────────────────────────────────────────────────
export interface InsightField {
  id: string
  name: string
  crop: string
  health_score: number | null
  previous_health_score: number | null
}

export interface InsightScan {
  id: number
  field_id: string | null
  disease: string
  severity: string
  confidence: number
  created_at: string
}

export interface Insight {
  type: 'warn' | 'info' | 'water'
  message: string
  /** Human-readable explanation of exactly which threshold fired and what the
   *  raw metric values were.  Kept in the DB record for traceability. */
  whyText: string
  /** Structured machine-readable trigger used as grounding context for the
   *  LLM narrator so it cannot invent numbers. */
  ruleTriggered: RuleTrigger
  signals: string[]
  confidence: number
  fieldId: string | null
  /** LLM-generated farmer-facing narration.  Populated by insightNarrator.ts
   *  after the rule engine runs; falls back to `message` if the LLM fails. */
  narrative?: string
}

/**
 * Structured description of the deterministic trigger that fired.
 * All numeric fields are the real values from the input — never invented.
 */
export interface RuleTrigger {
  rule: 'repeated_disease' | 'rain_expected' | 'skip_irrigation' | 'health_score_drop'
  fieldName?: string
  fieldId?: string
  /** For rule=repeated_disease */
  recentDiseases?: string[]
  recentSeverities?: string[]
  escalating?: boolean
  consecutiveAlertCount?: number
  /** For rule=rain_expected / skip_irrigation */
  precipitationProbability?: number
  humidity?: number
  /** For rule=health_score_drop */
  previousHealthScore?: number
  currentHealthScore?: number
  healthScoreDelta?: number
}

// ── Severity ranking (used to detect escalating trend) ───────────────────────
const SEVERITY_RANK: Record<string, number> = {
  None: 0,
  Low: 1,
  Medium: 2,
  High: 3,
}

/**
 * Deterministic rule-based insight generator.
 * Same pattern as farmAdvisory.ts — every rule is directly traceable to a real
 * input value; no invented numbers. Weather values used as-is from the API.
 */
export function generateInsights(
  fields: InsightField[],
  scans: InsightScan[],
  weather: WeatherData
): Insight[] {
  const insights: Insight[] = []

  // Group scans by field, ordered newest-first (caller should pass them sorted)
  const scansByField: Record<string, InsightScan[]> = {}
  for (const scan of scans) {
    if (!scan.field_id) continue
    if (!scansByField[scan.field_id]) scansByField[scan.field_id] = []
    scansByField[scan.field_id].push(scan)
  }

  // ── Rule 1: escalating or repeated non-Healthy scans per field ────────────
  for (const field of fields) {
    const fieldScans = scansByField[field.id] ?? []
    // Take the most recent 3 scans (already newest-first from the caller)
    const recent = fieldScans.slice(0, 3)
    if (recent.length < 2) continue

    const nonHealthy = recent.filter(s => s.disease !== 'Healthy')
    if (nonHealthy.length < 2) continue

    // Check for escalating severity in the two most recent scans
    // (index 0 = newest, index 1 = one before)
    const rankNew  = SEVERITY_RANK[recent[0].severity] ?? 0
    const rankPrev = SEVERITY_RANK[recent[1].severity] ?? 0
    const escalating = rankNew > rankPrev

    const consecutiveAlertCount = nonHealthy.length // 2 or 3
    const confidence = Math.min(90, 60 + 10 * consecutiveAlertCount)

    insights.push({
      type: 'warn',
      message: escalating
        ? `${field.name}: disease severity is increasing — action needed`
        : `${field.name}: repeated disease detections in recent scans`,
      whyText: escalating
        ? `Last ${recent.length} scans show escalating severity: ${recent.map(s => s.severity).join(' → ')}. Most recent disease: ${recent[0].disease}.`
        : `${consecutiveAlertCount} of the last ${recent.length} scans detected ${recent.filter(s => s.disease !== 'Healthy').map(s => s.disease).join(', ')}.`,
      ruleTriggered: {
        rule: 'repeated_disease',
        fieldName: field.name,
        fieldId: field.id,
        recentDiseases: recent.map(s => s.disease),
        recentSeverities: recent.map(s => s.severity),
        escalating,
        consecutiveAlertCount,
      },
      signals: ['📋 Scan history'],
      confidence,
      fieldId: field.id,
    })
  }

  // ── Rule 2: rain expected (precipitation alone) ───────────────────────────
  const precip = weather.precipitationProbability
  if (precip > 60) {
    insights.push({
      type: 'info',
      message: `Rain expected — consider delaying field operations`,
      whyText: `Current precipitation probability is ${precip}%, which is above the 60% advisory threshold. Rain may interfere with spraying, harvesting, or sowing.`,
      ruleTriggered: {
        rule: 'rain_expected',
        precipitationProbability: precip,
      },
      signals: ['🌦 Weather forecast'],
      confidence: precip, // real probability from the weather API — not invented
      fieldId: null,
    })
  }

  // ── Rule 3: rain + high humidity → delay irrigation ───────────────────────
  if (precip > 60 && weather.humidity > 50) {
    // Confidence = average margin above the two thresholds:
    //   precip margin: precip - 60  (0..40)
    //   humidity margin: humidity - 50  (0..50)
    // Average margin as a fraction of max possible margin (40), offset to 50..100 range.
    const precipMargin = precip - 60
    const humidMargin  = weather.humidity - 50
    const avgMargin    = (precipMargin + humidMargin) / 2
    const confidence   = Math.min(95, Math.round(50 + avgMargin))

    insights.push({
      type: 'water',
      message: `Skip irrigation today — rain and high humidity forecast`,
      whyText: `Precipitation probability is ${precip}% and humidity is ${weather.humidity}%. Both are above their thresholds (60% / 50%), making additional irrigation unnecessary and potentially harmful.`,
      ruleTriggered: {
        rule: 'skip_irrigation',
        precipitationProbability: precip,
        humidity: weather.humidity,
      },
      signals: ['🌦 Weather forecast', '💧 Humidity'],
      confidence,
      fieldId: null,
    })
  }

  // ── Rule 4: health_score dropped since last refresh ───────────────────────
  for (const field of fields) {
    const current  = field.health_score
    const previous = field.previous_health_score
    if (current == null || previous == null) continue
    const delta = previous - current // positive = drop
    if (delta <= 0) continue // no drop

    const confidence = Math.min(85, 50 + Math.abs(delta) * 5)

    insights.push({
      type: 'warn',
      message: `${field.name}: health score dropped by ${delta.toFixed(1)} points`,
      whyText: `Health score changed from ${previous} → ${current} on the last scan-based refresh. A sustained drop may indicate emerging disease pressure, water stress, or soil degradation.`,
      ruleTriggered: {
        rule: 'health_score_drop',
        fieldName: field.name,
        fieldId: field.id,
        previousHealthScore: previous,
        currentHealthScore: current,
        healthScoreDelta: delta,
      },
      signals: ['📊 Scan-based health score'],
      confidence: Math.round(confidence),
      fieldId: field.id,
    })
  }

  return insights
}
