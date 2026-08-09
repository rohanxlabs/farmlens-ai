/**
 * Tests for the insight narrator layer:
 *   1. The rule engine still produces correctly-typed ruleTriggered objects.
 *   2. narrateInsight() is called with the exact structured trigger from the rule engine.
 *   3. narrateInsight() falls back to the static message when the LLM call throws.
 */
import axios from 'axios'
import { generateInsights } from '../services/insightEngine'
import type { InsightField, InsightScan, RuleTrigger } from '../services/insightEngine'
import { narrateInsight } from '../services/insightNarrator'

// ── Axios mock ────────────────────────────────────────────────────────────────

jest.mock('axios')
const mockedAxiosPost = axios.post as jest.MockedFunction<typeof axios.post>

// ── Pool mock (aiCallLogger fires pool.query; suppress it) ────────────────────

jest.mock('../db/pool', () => ({
  pool: { query: jest.fn().mockResolvedValue({ rows: [] }) },
}))

// ── Fixtures ──────────────────────────────────────────────────────────────────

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

// ── Helper: build a fake successful OpenRouter response ───────────────────────

function mockLlmResponse(text: string) {
  mockedAxiosPost.mockResolvedValueOnce({
    data: { choices: [{ message: { content: text } }] },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 1 — Rule engine still produces correct ruleTriggered objects
// ─────────────────────────────────────────────────────────────────────────────

describe('insightEngine — ruleTriggered is populated correctly', () => {
  it('Rule 1 repeated_disease trigger contains field info and scan history', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'Low' }),
      makeScan({ disease: 'Blight', severity: 'Low' }),
    ]
    const [insight] = generateInsights([makeField()], scans, neutralWeather)
    expect(insight).toBeDefined()
    const t = insight.ruleTriggered
    expect(t.rule).toBe('repeated_disease')
    expect(t.fieldName).toBe('North Block')
    expect(t.fieldId).toBe('field-1')
    expect(t.recentDiseases).toEqual(['Blight', 'Blight'])
    expect(t.recentSeverities).toEqual(['Low', 'Low'])
    expect(t.escalating).toBe(false)
    expect(t.consecutiveAlertCount).toBe(2)
  })

  it('Rule 1 escalating flag is true when severity increases between the two most recent scans', () => {
    const scans = [
      makeScan({ disease: 'Blight', severity: 'High' }),
      makeScan({ disease: 'Blight', severity: 'Low' }),
    ]
    const [insight] = generateInsights([makeField()], scans, neutralWeather)
    expect(insight.ruleTriggered.escalating).toBe(true)
  })

  it('Rule 2 rain_expected trigger contains precipitationProbability', () => {
    const insights = generateInsights([], [], { ...neutralWeather, precipitationProbability: 75 })
    const info = insights.find(i => i.type === 'info')
    expect(info).toBeDefined()
    const t = info!.ruleTriggered
    expect(t.rule).toBe('rain_expected')
    expect(t.precipitationProbability).toBe(75)
  })

  it('Rule 3 skip_irrigation trigger contains both precip and humidity', () => {
    const insights = generateInsights(
      [], [],
      { ...neutralWeather, precipitationProbability: 70, humidity: 60 }
    )
    const water = insights.find(i => i.type === 'water')
    expect(water).toBeDefined()
    const t = water!.ruleTriggered
    expect(t.rule).toBe('skip_irrigation')
    expect(t.precipitationProbability).toBe(70)
    expect(t.humidity).toBe(60)
  })

  it('Rule 4 health_score_drop trigger contains all three score values', () => {
    const field = makeField({ health_score: 60, previous_health_score: 80 })
    const insights = generateInsights([field], [], neutralWeather)
    const warn = insights.find(i => i.type === 'warn' && i.fieldId === 'field-1')
    expect(warn).toBeDefined()
    const t = warn!.ruleTriggered
    expect(t.rule).toBe('health_score_drop')
    expect(t.previousHealthScore).toBe(80)
    expect(t.currentHealthScore).toBe(60)
    expect(t.healthScoreDelta).toBe(20)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Section 2 — narrateInsight calls LLM with the exact structured trigger
// ─────────────────────────────────────────────────────────────────────────────

describe('narrateInsight — LLM is called with the correct structured input', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-key'
  })

  it('returns the LLM-generated text on success', async () => {
    mockLlmResponse('Your field North Block has blight. Scout immediately.')
    const trigger: RuleTrigger = {
      rule: 'repeated_disease',
      fieldName: 'North Block',
      fieldId: 'field-1',
      recentDiseases: ['Blight', 'Blight'],
      recentSeverities: ['Low', 'Low'],
      escalating: false,
      consecutiveAlertCount: 2,
    }
    const result = await narrateInsight(trigger, 'static fallback', 'user-1')
    expect(result).toBe('Your field North Block has blight. Scout immediately.')
  })

  it('passes field name in the prompt for repeated_disease trigger', async () => {
    mockLlmResponse('Narrated text.')
    const trigger: RuleTrigger = {
      rule: 'repeated_disease',
      fieldName: 'South Paddock',
      fieldId: 'field-2',
      recentDiseases: ['Rust', 'Rust'],
      recentSeverities: ['Medium', 'Medium'],
      escalating: false,
      consecutiveAlertCount: 2,
    }
    await narrateInsight(trigger, 'fallback', 'user-1')
    const [, requestBody] = mockedAxiosPost.mock.calls[0]
    const userMsg = (requestBody as { messages: Array<{ role: string; content: string }> })
      .messages.find(m => m.role === 'user')?.content ?? ''
    expect(userMsg).toContain('South Paddock')
    expect(userMsg).toContain('Rust')
  })

  it('embeds exact precipitation percentage in the prompt for rain_expected', async () => {
    mockLlmResponse('Delay spraying.')
    const trigger: RuleTrigger = { rule: 'rain_expected', precipitationProbability: 78 }
    await narrateInsight(trigger, 'fallback', 'user-1')
    const [, requestBody] = mockedAxiosPost.mock.calls[0]
    const userMsg = (requestBody as { messages: Array<{ role: string; content: string }> })
      .messages.find(m => m.role === 'user')?.content ?? ''
    expect(userMsg).toContain('78')
  })

  it('embeds exact humidity and precip values in the prompt for skip_irrigation', async () => {
    mockLlmResponse('Skip irrigation today.')
    const trigger: RuleTrigger = { rule: 'skip_irrigation', precipitationProbability: 72, humidity: 65 }
    await narrateInsight(trigger, 'fallback', 'user-1')
    const [, requestBody] = mockedAxiosPost.mock.calls[0]
    const userMsg = (requestBody as { messages: Array<{ role: string; content: string }> })
      .messages.find(m => m.role === 'user')?.content ?? ''
    expect(userMsg).toContain('72')
    expect(userMsg).toContain('65')
  })

  it('embeds exact health score values in the prompt for health_score_drop', async () => {
    mockLlmResponse('Scout the field.')
    const trigger: RuleTrigger = {
      rule: 'health_score_drop',
      fieldName: 'East Block',
      fieldId: 'field-3',
      previousHealthScore: 82,
      currentHealthScore: 61,
      healthScoreDelta: 21,
    }
    await narrateInsight(trigger, 'fallback', 'user-1')
    const [, requestBody] = mockedAxiosPost.mock.calls[0]
    const userMsg = (requestBody as { messages: Array<{ role: string; content: string }> })
      .messages.find(m => m.role === 'user')?.content ?? ''
    expect(userMsg).toContain('82')
    expect(userMsg).toContain('61')
    expect(userMsg).toContain('21')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Section 3 — Fallback when LLM throws
// ─────────────────────────────────────────────────────────────────────────────

describe('narrateInsight — fallback path when LLM call fails', () => {
  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'test-key'
  })

  it('returns fallbackMessage when axios.post rejects (network error)', async () => {
    mockedAxiosPost.mockRejectedValueOnce(new Error('Network Error'))
    const trigger: RuleTrigger = { rule: 'rain_expected', precipitationProbability: 70 }
    const result = await narrateInsight(trigger, 'Rain expected — consider delaying operations', 'user-1')
    expect(result).toBe('Rain expected — consider delaying operations')
  })

  it('returns fallbackMessage when LLM returns an empty string', async () => {
    mockedAxiosPost.mockResolvedValueOnce({
      data: { choices: [{ message: { content: '' } }] },
    })
    const trigger: RuleTrigger = { rule: 'skip_irrigation', precipitationProbability: 70, humidity: 60 }
    const result = await narrateInsight(trigger, 'Skip irrigation today', 'user-1')
    expect(result).toBe('Skip irrigation today')
  })

  it('returns fallbackMessage when LLM returns no choices', async () => {
    mockedAxiosPost.mockResolvedValueOnce({ data: { choices: [] } })
    const trigger: RuleTrigger = { rule: 'health_score_drop', healthScoreDelta: 10, previousHealthScore: 80, currentHealthScore: 70 }
    const result = await narrateInsight(trigger, 'Health score dropped', 'user-1')
    expect(result).toBe('Health score dropped')
  })

  it('returns fallbackMessage when OPENROUTER_API_KEY is absent', async () => {
    delete process.env.OPENROUTER_API_KEY
    const trigger: RuleTrigger = { rule: 'rain_expected', precipitationProbability: 70 }
    const result = await narrateInsight(trigger, 'static fallback text', 'user-1')
    expect(result).toBe('static fallback text')
    expect(mockedAxiosPost).not.toHaveBeenCalled()
    // Restore for subsequent tests
    process.env.OPENROUTER_API_KEY = 'test-key'
  })
})
