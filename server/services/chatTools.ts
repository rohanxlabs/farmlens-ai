import type Groq from 'groq-sdk'
import { getFields, getField } from './fieldRepository'
import { getScans } from '../db'
import { fetchWeather, fetchForecast } from './weather'
import { retrieveRelevant } from './retrieval'
import { extractNonChemicalEvidence } from './knowledgeGuidance'
import { z } from 'zod'

function summarizeScan(scan: {
  disease: string
  confidence: number
  severity: string
  affected_area?: string
  created_at?: Date | string
}) {
  return {
    disease: scan.disease,
    confidence: Number(scan.confidence),
    severity: scan.severity,
    affected_area: scan.affected_area,
    created_at: scan.created_at,
  }
}

// ── Tool definitions (OpenAI/Groq-compatible schema) ─────────────────────────

export const CHAT_TOOL_DEFINITIONS: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'get_field_health',
      description:
        'Returns health score, crop type, acreage, and recent scan summary for one field (by fieldId) or all fields belonging to the authenticated user. Use this before answering questions about field health, disease status, or crop condition.',
      parameters: {
        type: 'object',
        properties: {
          fieldId: {
            type: 'string',
            description: 'UUID of the field to look up. Omit to return all fields.'
          }
        },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_recent_scans',
      description:
        'Returns candidate disease labels, confidence estimates, severity, and timestamps for the authenticated user. No chemical treatment fields are exposed.',
      parameters: {
        type: 'object',
        properties: {
          fieldId: {
            type: 'string',
            description: 'UUID of the field to filter scans by. Omit to return scans across all fields.'
          },
          limit: {
            type: 'number',
            description: 'Maximum number of scans to return (1–20, default 5).'
          }
        },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_weather_forecast',
      description:
        'Returns current weather conditions and a 7-day forecast for the user\'s saved location. Use this before answering questions about spraying windows, irrigation needs, or weather-dependent farming decisions.',
      parameters: {
        type: 'object',
        properties: {},
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        'Searches curated agricultural references for source-cited non-chemical cultural and IPM management guidance. Chemical product and application information is withheld.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'A disease name or non-chemical management question, such as tomato early blight crop rotation or wheat rust-resistant varieties.'
          }
        },
        required: ['query']
      }
    }
  }
]

// ── Tool context (scoped per request) ─────────────────────────────────────────

export interface ToolContext {
  userId: string
  /** Client-supplied location, required for the weather tool. */
  lat?: number
  lon?: number
}

const TOOL_ARGUMENTS: Record<string, z.ZodType> = {
  get_field_health: z.object({ fieldId: z.string().trim().min(1).max(100).optional() }).strict(),
  get_recent_scans: z.object({
    fieldId: z.string().trim().min(1).max(100).optional(),
    limit: z.number().int().min(1).max(20).optional(),
  }).strict(),
  get_weather_forecast: z.object({}).strict(),
  search_knowledge_base: z.object({ query: z.string().trim().min(1).max(200) }).strict(),
}

// ── Tool executor ─────────────────────────────────────────────────────────────

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<string> {
  const schema = TOOL_ARGUMENTS[name]
  if (!schema) throw new Error(`Unknown tool: ${name}`)
  const validation = schema.safeParse(args)
  if (!validation.success) {
    throw new Error(`Invalid arguments for ${name}: ${validation.error.issues.map(issue => issue.message).join('; ')}`)
  }
  const validatedArgs = validation.data as Record<string, unknown>

  switch (name) {
    case 'get_field_health': {
      const fieldId = validatedArgs.fieldId as string | undefined
      if (fieldId) {
        const field = await getField(ctx.userId, fieldId)
        if (!field) return JSON.stringify({ error: 'Field not found or not owned by you.' })
        const scans = await getScans(ctx.userId, { fieldId, limit: 5 })
        return JSON.stringify({ field, recentScans: scans.map(summarizeScan) })
      }
      const fields = await getFields(ctx.userId)
      return JSON.stringify({ fields })
    }

    case 'get_recent_scans': {
      const fieldId = validatedArgs.fieldId as string | undefined
      const limit = (validatedArgs.limit as number | undefined) ?? 5
      const scans = await getScans(ctx.userId, { fieldId, limit })
      return JSON.stringify({ scans: scans.map(summarizeScan) })
    }

    case 'get_weather_forecast': {
      if (ctx.lat === undefined || ctx.lon === undefined) {
        return JSON.stringify({
          error: 'Location not provided. Ask the user to share their location or check settings.'
        })
      }
      const [weather, forecast] = await Promise.all([
        fetchWeather(ctx.lat, ctx.lon),
        fetchForecast(ctx.lat, ctx.lon)
      ])
      return JSON.stringify({ current: weather, forecast })
    }

    case 'search_knowledge_base': {
      const query = validatedArgs.query as string
      const chunks = await retrieveRelevant(query, 3, ctx.userId)
      if (chunks.length === 0) {
        return JSON.stringify({ results: [], note: 'No relevant knowledge base entries found for this query.' })
      }
      const evidence = extractNonChemicalEvidence(chunks)
      if (evidence.advice.length === 0) {
        return JSON.stringify({ results: [], note: 'No source-supported non-chemical management guidance was found. Do not provide chemical application advice; recommend local extension review.' })
      }
      return JSON.stringify({
        results: Object.entries(evidence.sourceAdvice).map(([source, content]) => ({ source, content })),
      })
    }

    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}
