import { WeatherData } from './weather'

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
  whyText: string
  signals: string[]
  confidence: number
  fieldId: string | null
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
      message: `${field.name}: satellite health score dropped by ${delta.toFixed(1)} points`,
      whyText: `Health score changed from ${previous} → ${current} on the last simulated satellite pass. A sustained drop may indicate emerging disease pressure, water stress, or soil degradation.`,
      signals: ['🛰 Satellite health (simulated)'],
      confidence: Math.round(confidence),
      fieldId: field.id,
    })
  }

  return insights
}
