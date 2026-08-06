import axios, { AxiosError } from 'axios';

interface DiseaseAnalysis {
  disease: string;
  confidence: number;
  severity: string;
  affectedArea: string;
  treatment: {
    pesticide: string;
    dosage: string;
    schedule: string;
  };
  description: string;
}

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
  prompt: string
): Promise<DiseaseAnalysis> {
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

  const aiResponse = response.data.choices[0]?.message?.content || '';
  const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('No valid JSON found in AI response');
  }
  return JSON.parse(jsonMatch[0]) as DiseaseAnalysis;
}

export async function analyzeImage(
  imageBuffer: Buffer,
  mimeType: string
): Promise<DiseaseAnalysis> {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured in environment variables');
  }

  const base64Image = imageBuffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  const prompt = `You are an expert agricultural plant pathologist. Analyze this crop image and respond ONLY with a valid JSON object in this exact format, no extra text:
{
  "disease": "disease name or Healthy",
  "confidence": 92,
  "severity": "Low | Medium | High | None",
  "affectedArea": "estimated % or description",
  "treatment": {
    "pesticide": "name or none required",
    "dosage": "amount per litre",
    "schedule": "how often and for how long"
  },
  "description": "2 sentence explanation of the disease"
}`;

  // Use env override as first choice, then fall through the free model list
  const primaryModel = process.env.OPENROUTER_VISION_MODEL;
  const modelsToTry = primaryModel
    ? [primaryModel, ...FREE_VISION_MODELS.filter(m => m !== primaryModel)]
    : FREE_VISION_MODELS;

  let lastError: Error = new Error('No models available');

  for (const model of modelsToTry) {
    try {
      const result = await callOpenRouter(apiKey, model, dataUrl, prompt);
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
