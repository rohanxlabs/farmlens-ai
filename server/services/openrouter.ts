import axios, { AxiosError } from 'axios';
import { DiseaseAnalysisSchema, DiseaseAnalysis } from '../schemas/diseaseAnalysis';
import { DISEASE_ANALYSIS_PROMPT, DISEASE_ANALYSIS_PROMPT_VERSION } from '../prompts/diseaseAnalysis';
import { logAiCall } from './aiCallLogger';

// Re-export the type so callers that imported it from here continue to work
export type { DiseaseAnalysis };

// Free vision models tried in order — first available wins
const FREE_VISION_MODELS = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-nano-12b-v2-vl:free',
];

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
        }
      }
    );
    aiResponse = response.data.choices[0]?.message?.content || '';
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const message = (err as AxiosError<any>).response?.data?.error?.message ?? (err as Error).message;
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
    return validation.data;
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
    const message = (err as AxiosError<any>).response?.data?.error?.message ?? (err as Error).message;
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
    return repairValidation.data;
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

export async function analyzeImage(
  imageBuffer: Buffer,
  mimeType: string,
  userId?: string
): Promise<DiseaseAnalysis> {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured in environment variables');
  }

  const base64Image = imageBuffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  // Use env override as first choice, then fall through the free model list
  const primaryModel = process.env.OPENROUTER_VISION_MODEL;
  const modelsToTry = primaryModel
    ? [primaryModel, ...FREE_VISION_MODELS.filter(m => m !== primaryModel)]
    : FREE_VISION_MODELS;

  let lastError: Error = new Error('No models available');

  for (const model of modelsToTry) {
    try {
      const result = await callOpenRouter(apiKey, model, dataUrl, DISEASE_ANALYSIS_PROMPT, userId);
      if (model !== modelsToTry[0]) {
        console.log(`✅ Image analysis succeeded with fallback model: ${model}`);
      }
      return result;
    } catch (err: any) {
      const status: number | undefined = (err as AxiosError<any>).response?.data?.error?.code;
      const message: string = (err as AxiosError<any>).response?.data?.error?.message ?? err.message;
      console.warn(`OpenRouter model "${model}" failed (${status ?? 'unknown'}): ${message}`);

      // Only fall through to next model on rate-limit (429) or not-found (404/400)
      if (status === 429 || status === 404 || status === 400) {
        lastError = new Error(message);
        continue;
      }

      // Any other error (auth, bad request, parse failure) — surface immediately
      console.error('OpenRouter API error:', (err as AxiosError).response?.data ?? err.message);
      throw new Error('Failed to analyze image with AI');
    }
  }

  // All models exhausted — give a helpful message to the client
  console.error('All OpenRouter vision models are rate-limited or unavailable.');
  throw Object.assign(new Error('AI service is temporarily busy — please try again in a moment'), {
    rateLimited: true,
    detail: lastError.message,
  });
}
