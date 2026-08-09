/**
 * Insight Narrator — thin LLM layer on top of the deterministic rule engine.
 *
 * Takes the structured `RuleTrigger` produced by insightEngine.ts (which
 * contains only real, measured values) and calls an LLM to produce a
 * farmer-facing natural-language explanation with a concrete next action.
 *
 * The LLM is explicitly instructed NOT to invent numbers — every metric
 * embedded in the prompt comes directly from the rule engine output.
 *
 * Falls back to the static `fallbackMessage` string (the existing rule-engine
 * `message` field) if the LLM call fails for any reason, so the feature is
 * always available to end users.
 */
import axios from 'axios'
import type { AxiosError } from 'axios'
import { logAiCall } from './aiCallLogger'
import type { RuleTrigger } from './insightEngine'
import logger from './logger'

export const INSIGHT_NARRATOR_PROMPT_VERSION = 'insight-narrator-v1'

// ── Prompt builder ────────────────────────────────────────────────────────────

/**
 * Builds the system + user prompt pair from a structured rule trigger.
 * All numbers come from the trigger object — the LLM is only asked to
 * rephrase and add agronomic context.
 */
function buildPrompt(trigger: RuleTrigger): { system: string; user: string } {
  const system =
    'You are an agricultural advisor assistant. ' +
    'Write a short, direct, farmer-facing explanation (2–3 sentences) of the issue ' +
    'and one concrete next action the farmer should take. ' +
    'Use plain language — no jargon, no markdown. ' +
    'IMPORTANT: Only reference the exact numbers given to you; do NOT invent or estimate any metric values.'

  let user: string

  switch (trigger.rule) {
    case 'repeated_disease': {
      const diseases = (trigger.recentDiseases ?? []).filter(d => d !== 'Healthy').join(', ')
      const severities = (trigger.recentSeverities ?? []).join(' → ')
      const fieldDesc = trigger.fieldName ? `field "${trigger.fieldName}"` : 'a field'
      user = trigger.escalating
        ? `Alert for ${fieldDesc}: disease severity has been escalating (${severities}). ` +
          `The most recent detections are: ${diseases}. ` +
          `This covered ${trigger.consecutiveAlertCount ?? 2} of the last scans. ` +
          `Explain why this matters and what the farmer should do next.`
        : `Alert for ${fieldDesc}: ${trigger.consecutiveAlertCount ?? 2} of the most recent scans ` +
          `detected disease (${diseases}) at severity levels (${severities}). ` +
          `Explain why repeated detections are a concern and what the farmer should do next.`
      break
    }
    case 'rain_expected': {
      user =
        `Weather forecast: precipitation probability is ${trigger.precipitationProbability}%, ` +
        `which exceeds the 60% advisory threshold. ` +
        `Explain the risk to upcoming field operations and what the farmer should do next.`
      break
    }
    case 'skip_irrigation': {
      user =
        `Weather forecast: precipitation probability is ${trigger.precipitationProbability}% ` +
        `and humidity is ${trigger.humidity}%. Both exceed their advisory thresholds (60% / 50%). ` +
        `Explain why irrigation should be skipped today and what the farmer should monitor instead.`
      break
    }
    case 'health_score_drop': {
      const fieldDesc = trigger.fieldName ? `field "${trigger.fieldName}"` : 'a field'
      user =
        `Alert for ${fieldDesc}: the health score dropped from ` +
        `${trigger.previousHealthScore} to ${trigger.currentHealthScore} ` +
        `(a drop of ${trigger.healthScoreDelta?.toFixed(1)} points) since the last refresh. ` +
        `Explain the possible causes and what the farmer should investigate first.`
      break
    }
    default: {
      user = `An agricultural alert was triggered. Provide a brief farmer-facing explanation.`
    }
  }

  return { system, user }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Calls the LLM via OpenRouter to narrate a structured rule trigger.
 * Returns the narrated string on success, or `fallbackMessage` if the call
 * fails (network error, missing API key, rate limit, etc.).
 */
export async function narrateInsight(
  trigger: RuleTrigger,
  fallbackMessage: string,
  userId?: string
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    logger.warn('OPENROUTER_API_KEY not set — skipping insight narration')
    return fallbackMessage
  }

  const model =
    process.env.OPENROUTER_NARRATOR_MODEL ||
    process.env.OPENROUTER_PAID_MODEL ||
    'google/gemma-4-31b-it:free'

  const { system, user } = buildPrompt(trigger)
  const t0 = Date.now()

  try {
    const response = await axios.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user',   content: user   },
        ],
        max_tokens: 150,
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15_000,
      }
    )

    const text: string = response.data?.choices?.[0]?.message?.content?.trim() ?? ''
    if (!text) throw new Error('Empty response from LLM')

    logAiCall({
      userId,
      callType: 'insight_narration',
      model,
      promptVersion: INSIGHT_NARRATOR_PROMPT_VERSION,
      success: true,
      latencyMs: Date.now() - t0,
    })

    return text
  } catch (err) {
    const message =
      (err as AxiosError<{ error?: { message?: string } }>).response?.data?.error?.message ??
      (err instanceof Error ? err.message : String(err))

    logAiCall({
      userId,
      callType: 'insight_narration',
      model,
      promptVersion: INSIGHT_NARRATOR_PROMPT_VERSION,
      success: false,
      latencyMs: Date.now() - t0,
      errorMessage: message,
    })

    logger.warn({ err: message, rule: trigger.rule }, 'Insight narration failed — using fallback')
    return fallbackMessage
  }
}
