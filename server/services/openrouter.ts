import axios from 'axios';
import type { AxiosError } from 'axios';
import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis';
import { DiseaseAnalysisSchema } from '../schemas/diseaseAnalysis';
import { DISEASE_ANALYSIS_PROMPT, DISEASE_ANALYSIS_PROMPT_VERSION } from '../prompts/diseaseAnalysis';
import { logAiCall } from './aiCallLogger';
import { hashImageBuffer, getCachedResult, setCachedResult } from './scanCache';
import { applySafetyFilter } from './aiSafetyFilter';
import { retrieveRelevant } from './retrieval';
import { extractNonChemicalEvidence } from './knowledgeGuidance';
import logger from './logger';

// Re-export the type so callers that imported it from here continue to work
export type { DiseaseAnalysis };

export interface AnalyzeImageOptions {
  /** Skip both cache reads and writes. Intended for independent evaluation calls. */
  bypassCache?: boolean;
  /** Receives the provider model and elapsed time for the successful vision request. */
  onModelCall?: (call: { model: string; latencyMs: number; promptVersion: string }) => void;
}

// Shape of error body returned by OpenRouter's API
interface OpenRouterErrorBody {
  error?: { message?: string; code?: number }
}

// ── Model priority list ───────────────────────────────────────────────────────
//
// Order: paid (if configured) → free fallbacks.
//
// Set OPENROUTER_PAID_MODEL in .env to a model that has an SLA, e.g.:
//   google/gemini-2.0-flash-001   (fast, cheap, good vision)
//   anthropic/claude-3-haiku      (reliable, moderate cost)
//   openai/gpt-4o-mini            (strong vision, low cost)
//
// When set, the paid model runs first; free models are used only if it fails.
// When unset, only free models are attempted (original behaviour).
//
// The legacy OPENROUTER_VISION_MODEL env var is preserved as an alias for
// OPENROUTER_PAID_MODEL so existing deployments don't break.

const FREE_VISION_MODELS = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
];

function buildModelList(): string[] {
  // Paid model takes precedence (check both the new and legacy env var names)
  const paid = process.env.OPENROUTER_PAID_MODEL || process.env.OPENROUTER_VISION_MODEL;
  const paidIsFreeTier = paid?.endsWith(':free') ?? true;

  if (paid && !paidIsFreeTier) {
    // Put the paid model first, then append free fallbacks (deduplicated)
    return [paid, ...FREE_VISION_MODELS];
  }

  if (paid && paidIsFreeTier) {
    // Legacy behaviour: user explicitly chose a free model as primary
    return [paid, ...FREE_VISION_MODELS.filter(m => m !== paid)];
  }

  return FREE_VISION_MODELS;
}

// ── Core OpenRouter call ──────────────────────────────────────────────────────

async function callOpenRouter(
  apiKey: string,
  model: string,
  dataUrl: string,
  prompt: string,
  userId: string | undefined
): Promise<DiseaseAnalysis> {
  // ── Initial attempt ─────────────────────────────────────────────────────
  const t0 = Date.now();
  let aiResponse: string;
  try {
    const response = await axios.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } }
            ]
          }
        ]
      },
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 60_000, // 60-second per-request timeout
      }
    );
    aiResponse = response.data.choices[0]?.message?.content || '';
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const message = (err as AxiosError<OpenRouterErrorBody>).response?.data?.error?.message ?? (err as Error).message;
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: false,
      latencyMs,
      errorMessage: message,
    });
    throw err;
  }

  const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    const latencyMs = Date.now() - t0;
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: false,
      latencyMs,
      errorMessage: 'No valid JSON found in AI response',
    });
    throw new Error('No valid JSON found in AI response');
  }

  const parsed = JSON.parse(jsonMatch[0]);
  const validation = DiseaseAnalysisSchema.safeParse(parsed);

  if (validation.success) {
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: true,
      latencyMs: Date.now() - t0,
    });
    return applySafetyFilter(validation.data, userId);
  }

  // ── Validation failed: one repair attempt ──────────────────────────────
  const zodSummary = validation.error.issues
    .map(e => `${e.path.map(String).join('.')}: ${e.message}`)
    .join('; ');

  logAiCall({
    userId,
    callType: 'vision_analysis',
    model,
    promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
    success: false,
    latencyMs: Date.now() - t0,
    errorMessage: `Zod validation failed: ${zodSummary}`,
  });

  const t1 = Date.now();
  let repairResponse: string;
  try {
    const repairResult = await axios.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } }
            ]
          },
          {
            role: 'assistant',
            content: aiResponse
          },
          {
            role: 'user',
            content: `Your previous response was invalid: ${zodSummary}. Return ONLY the corrected JSON object matching the exact schema, no other text.`
          }
        ]
      },
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      }
    );
    repairResponse = repairResult.data.choices[0]?.message?.content || '';
  } catch (err) {
    const latencyMs = Date.now() - t1;
    const message = (err as AxiosError<OpenRouterErrorBody>).response?.data?.error?.message ?? (err as Error).message;
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: false,
      latencyMs,
      errorMessage: `Repair attempt failed: ${message}`,
    });
    throw err;
  }

  const repairJsonMatch = repairResponse.match(/\{[\s\S]*\}/);
  if (!repairJsonMatch) {
    const latencyMs = Date.now() - t1;
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: false,
      latencyMs,
      errorMessage: 'Repair attempt: no valid JSON found',
    });
    throw new Error('No valid JSON found in AI response');
  }

  const repairParsed = JSON.parse(repairJsonMatch[0]);
  const repairValidation = DiseaseAnalysisSchema.safeParse(repairParsed);

  if (repairValidation.success) {
    logAiCall({
      userId,
      callType: 'vision_analysis',
      model,
      promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      success: true,
      latencyMs: Date.now() - t1,
    });
    return applySafetyFilter(repairValidation.data, userId);
  }

  const repairZodSummary = repairValidation.error.issues
    .map(e => `${e.path.map(String).join('.')}: ${e.message}`)
    .join('; ');
  const latencyMs = Date.now() - t1;
  logAiCall({
    userId,
    callType: 'vision_analysis',
    model,
    promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
    success: false,
    latencyMs,
    errorMessage: `Repair attempt zod validation failed: ${repairZodSummary}`,
  });
  throw new Error(`Schema validation failed after repair attempt: ${repairZodSummary}`);
}

// ── Public entry point ────────────────────────────────────────────────────────

// ── RAG grounding ─────────────────────────────────────────────────────────────

/**
 * Augments a disease analysis result with RAG-retrieved knowledge chunks.
 * Retrieves top-3 chunks for non-chemical management, extracts bullet guidance
 * without chemical application content, and records contributing source files.
 *
 * Only runs for actionable disease results — not for "Healthy" or
 * "Not a crop image", which needs no management guidance.
 */
async function augmentWithKnowledge(
  result: DiseaseAnalysis,
  userId?: string
): Promise<DiseaseAnalysis> {
  const disease = result.disease.toLowerCase()
  if (disease === 'healthy' || disease === 'not a crop image') {
    return result;
  }

  const query = `${result.disease} non-chemical cultural integrated pest management`;
  const chunks = await retrieveRelevant(query, 3, userId);
  const { advice, sources } = extractNonChemicalEvidence(chunks)

  return {
    ...result,
    managementAdvice: advice.length > 0
      ? advice
      : ['No source-supported non-chemical guidance was found for this candidate. Ask a local agricultural extension specialist to confirm the symptoms and next steps.'],
    sources,
  };
}

// ── Public entry point ────────────────────────────────────────────────────────

export async function analyzeImage(
  imageBuffer: Buffer,
  mimeType: string,
  userId?: string,
  options: AnalyzeImageOptions = {}
): Promise<DiseaseAnalysis> {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured in environment variables');
  }

  // ── Cache check ──────────────────────────────────────────────────────────
  // Hash is computed on the already-processed buffer (sharp-normalised JPEG)
  // so visually identical images uploaded in different source formats still hit.
  const imageHash = hashImageBuffer(imageBuffer);
  const cached = options.bypassCache ? null : await getCachedResult(imageHash);
  if (cached) {
    const disease = cached.disease.trim().toLowerCase();
    const usesCurrentAdviceBoundary =
      disease === 'healthy' || disease === 'not a crop image' || Array.isArray(cached.managementAdvice);
    if (usesCurrentAdviceBoundary) {
      logger.info({ imageHash: imageHash.slice(0, 12), userId }, 'scan_cache hit — skipping AI call');
      return applySafetyFilter(cached, userId);
    }
    logger.info({ imageHash: imageHash.slice(0, 12), userId }, 'Ignoring legacy scan_cache result without current advice metadata');
  }

  const base64Image = imageBuffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  const modelsToTry = buildModelList();
  let lastError: Error = new Error('No models available');

  for (const model of modelsToTry) {
    const modelCallStart = Date.now();
    try {
      const result = await callOpenRouter(apiKey, model, dataUrl, DISEASE_ANALYSIS_PROMPT, userId);
      options.onModelCall?.({
        model,
        latencyMs: Date.now() - modelCallStart,
        promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      });
      if (model !== modelsToTry[0]) {
        logger.info({ model, userId }, 'Image analysis succeeded with fallback model');
      }

      // ── RAG augmentation ─────────────────────────────────────────────────
      // Retrieve non-chemical management guidance with source citations.
      // Retrieval failures produce a visible safe fallback in the result.
      const augmented = await augmentWithKnowledge(result, userId).catch(err => {
        logger.warn({ err }, 'Knowledge augmentation failed — returning safe fallback guidance');
        return {
          ...result,
          managementAdvice: ['No source-supported non-chemical guidance is available. Ask a local agricultural extension specialist to confirm the symptoms and next steps.'],
          sources: [],
        };
      });

      // Store in cache before returning (async — don't await to keep response fast)
      if (!options.bypassCache) {
        setCachedResult(imageHash, augmented).catch(err =>
          logger.warn({ err }, 'Failed to store result in scan_cache')
        );
      }
      return augmented;
    } catch (err) {
      const axiosErr = err as AxiosError<OpenRouterErrorBody>;
      const status: number | undefined = axiosErr.response?.status ?? axiosErr.response?.data?.error?.code;
      const message: string = axiosErr.response?.data?.error?.message ?? (err instanceof Error ? err.message : String(err));
      options.onModelCall?.({
        model,
        latencyMs: Date.now() - modelCallStart,
        promptVersion: DISEASE_ANALYSIS_PROMPT_VERSION,
      });
      logger.warn({ model, status: status ?? 'unknown', message }, 'OpenRouter model failed');

      // Fall through only for model/provider availability failures. A 400 can
      // indicate a malformed request, so surface it instead of hiding the bug.
      if (status === 404 || status === 429 || status === 502 || status === 503 || status === 504) {
        lastError = new Error(message);
        continue;
      }

      // Any other error (auth, malformed request, parse failure) surfaces immediately.
      logger.error({ err: axiosErr.response?.data ?? message }, 'OpenRouter API error');
      throw new Error('Failed to analyze image with AI', { cause: err });
    }
  }

  // All models exhausted — give a helpful message to the client
  logger.error('All OpenRouter vision models are rate-limited or unavailable');
  throw Object.assign(new Error('AI service is temporarily busy — please try again in a moment'), {
    rateLimited: true,
    detail: lastError.message,
  });
}
