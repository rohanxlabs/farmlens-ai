import type { InsightField, InsightScan } from '../services/insightEngine';
import { generateInsights } from '../services/insightEngine'

// ── Base fixtures ────────────────────────────────────────────────────────────

const neutralWeather = {
  temperature: 22,
  feelsLike: 20,
  humidity: 40,
  windSpeed: 8,
  precipitationProbability: 10,
  weatherCode: 1,
  isDay: true,
}

const makeField = (overrides: Partial<InsightField> = {}): InsightField => ({
  id: 'field-1',
  name: 'North Block',
  crop: 'Wheat',
  health_score: 80,
  previous_health_score: 80,
  ...overrides,
})

let scanId = 0
const makeScan = (overrides: Partial<InsightScan> = {}): InsightScan => ({
  id: ++scanId,
  field_id: 'field-1',
  disease: 'Healthy',
  severity: 'None',
  confidence: 90,
  created_at: new Date().toISOString(),
  ...overrides,
})

// ── Rule 1: repeated / escalating disease detections ──────────────────────

describe('Rule 1 — repeated disease detections', () => {
  it('does NOT fire when fewer than 2 non-healthy scans in the last 3', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Low' }),
      makeScan({ disease: 'Healthy', severity: 'None' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(0)
  })

  it('fires when 2 of the last 3 scans are non-Healthy', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Low' }),
      makeScan({ disease: 'Blight', severity: 'Low' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(1)
    expect(warns[0].message).toMatch(/repeated/i)
  })

  it('reports escalating message when severity increased between the 2 most recent scans', () => {
    // newest first: High then Low → escalating
    const scans = [
      makeScan({ disease: 'Blight', severity: 'High' }),
      makeScan({ disease: 'Blight', severity: 'Low' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(1)
    expect(warns[0].message).toMatch(/increasing/i)
  })

  it('reports repeated (not escalating) when severity is same in last 2 scans', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Medium' }),
      makeScan({ disease: 'Blight', severity: 'Medium' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(1)
    expect(warns[0].message).toMatch(/repeated/i)
  })

  it('confidence is capped at 90 with 3 consecutive non-healthy scans', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Medium' }),
      makeScan({ disease: 'Blight', severity: 'Medium' }),
      makeScan({ disease: 'Blight', severity: 'Medium' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warn = insights.find(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warn).toBeDefined()
    expect(warn!.confidence).toBeLessThanOrEqual(90)
    expect(warn!.confidence).toBeGreaterThan(0)
  })

  it('only looks at scans that belong to the field — unlinked scans are ignored', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Low', field_id: 'other-field' }),
      makeScan({ disease: 'Blight', severity: 'Low', field_id: 'other-field' }),
    ]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.fieldId === 'field-1')
    expect(warns).toHaveLength(0)
  })

  it('does not fire when only 1 recent scan exists', () => {
    const scans = [makeScan({ disease: 'Blight', severity: 'High' })]
    const insights = generateInsights([makeField()], scans, neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(0)
  })
})

// ── Rule 2: rain expected ────────────────────────────────────────────────────

describe('Rule 2 — rain expected', () => {
  it('does NOT fire when precipitation ≤ 60%', () => {
    const insights = generateInsights([], [], { ...neutralWeather, precipitationProbability: 60 })
    expect(insights.filter(i => i.type === 'info')).toHaveLength(0)
  })

  it('fires an info insight when precipitation > 60%', () => {
    const insights = generateInsights([], [], { ...neutralWeather, precipitationProbability: 65 })
    const info = insights.filter(i => i.type === 'info')
    expect(info).toHaveLength(1)
    expect(info[0].message).toMatch(/rain/i)
    expect(info[0].fieldId).toBeNull()
  })

  it('uses the real precipitation value as confidence', () => {
    const insights = generateInsights([], [], { ...neutralWeather, precipitationProbability: 75 })
    const info = insights.find(i => i.type === 'info')
    expect(info?.confidence).toBe(75)
  })
})

// ── Rule 3: rain + high humidity → skip irrigation ──────────────────────────

describe('Rule 3 — skip irrigation when rain + high humidity', () => {
  it('does NOT fire when only precipitation is above threshold (humidity ≤ 50)', () => {
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 65, humidity: 50 }
    )
    expect(insights.filter(i => i.type === 'water')).toHaveLength(0)
  })

  it('does NOT fire when only humidity is above threshold (precip ≤ 60)', () => {
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 55, humidity: 60 }
    )
    expect(insights.filter(i => i.type === 'water')).toHaveLength(0)
  })

  it('fires a water insight when BOTH precipitation > 60 AND humidity > 50', () => {
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 70, humidity: 60 }
    )
    const water = insights.filter(i => i.type === 'water')
    expect(water).toHaveLength(1)
    expect(water[0].message).toMatch(/skip irrigation/i)
    expect(water[0].fieldId).toBeNull()
  })

  it('confidence is clamped to 95 maximum', () => {
    // Max margins: precip=100 (margin=40), humidity=100 (margin=50) → avg=45 → 95
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 100, humidity: 100 }
    )
    const water = insights.find(i => i.type === 'water')
    expect(water?.confidence).toBeLessThanOrEqual(95)
  })
})

// ── Rule 4: health score drop ────────────────────────────────────────────────

describe('Rule 4 — health score dropped', () => {
  it('does NOT fire when health score is stable (no change)', () => {
    const field = makeField({ health_score: 80, previous_health_score: 80 })
    const insights = generateInsights([field], [], neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    // Rule 1 won't fire (no scans), rule 4 won't fire (no drop)
    expect(warns).toHaveLength(0)
  })

  it('does NOT fire when health score improved', () => {
    const field = makeField({ health_score: 85, previous_health_score: 70 })
    const insights = generateInsights([field], [], neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(0)
  })

  it('fires a warn insight when health score dropped', () => {
    const field = makeField({ health_score: 60, previous_health_score: 80 })
    const insights = generateInsights([field], [], neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(1)
    expect(warns[0].message).toMatch(/dropped/i)
    expect(warns[0].message).toContain('20')
  })

  it('does NOT fire when either health score is null', () => {
    const field = makeField({ health_score: null, previous_health_score: 80 })
    const insights = generateInsights([field], [], neutralWeather)
    const warns = insights.filter(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warns).toHaveLength(0)
  })

  it('confidence scales with the size of the drop, capped at 85', () => {
    const bigDrop = makeField({ health_score: 10, previous_health_score: 90 })
    const insights = generateInsights([bigDrop], [], neutralWeather)
    const warn = insights.find(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warn?.confidence).toBeLessThanOrEqual(85)
    expect(warn?.confidence).toBeGreaterThan(50)
  })
})

// ── Empty inputs ──────────────────────────────────────────────────────────────

describe('empty inputs', () => {
  it('returns empty array with no fields, scans, or notable weather', () => {
    const insights = generateInsights([], [], neutralWeather)
    expect(insights).toHaveLength(0)
  })

  it('returns only weather insights when no fields are provided', () => {
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 80, humidity: 70 }
    )
    // Rule 2 (info) + Rule 3 (water) should fire, but no field-level rules
    expect(insights.filter(i => i.fieldId !== null)).toHaveLength(0)
    expect(insights.filter(i => i.fieldId === null).length).toBeGreaterThanOrEqual(2)
  })
})
