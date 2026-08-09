import type Groq from 'groq-sdk'
import { getFields, getField } from './fieldRepository'
import { getScans } from '../db'
import { fetchWeather, fetchForecast } from './weather'
import { retrieveRelevant } from './retrieval'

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
        'Returns the most recent disease scan results for the authenticated user, optionally filtered to a specific field. Use this before answering questions about plant diseases, scan history, or treatment recommendations.',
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
        'Searches the FarmLens agricultural knowledge base for treatment protocols, disease management guides, pesticide dosing, IPM strategies, and general agronomic reference information. Use this when the user asks about treatment options, fungicide programmes, safe dosing, crop rotation, or resistance management — especially when you need grounded, source-cited information rather than relying on general knowledge.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The disease name, treatment topic, or agronomic question to search for. Be specific — e.g. "tomato early blight fungicide treatment", "wheat rust management", "safe pesticide dosing".'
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

// ── Tool executor ─────────────────────────────────────────────────────────────

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<string> {
  switch (name) {
    case 'get_field_health': {
      const fieldId = typeof args.fieldId === 'string' ? args.fieldId : undefined
      if (fieldId) {
        const field = await getField(ctx.userId, fieldId)
        if (!field) return JSON.stringify({ error: 'Field not found or not owned by you.' })
        const scans = await getScans(ctx.userId, { fieldId, limit: 5 })
        return JSON.stringify({ field, recentScans: scans })
      }
      const fields = await getFields(ctx.userId)
      return JSON.stringify({ fields })
    }

    case 'get_recent_scans': {
      const fieldId = typeof args.fieldId === 'string' ? args.fieldId : undefined
      const rawLimit = typeof args.limit === 'number' ? args.limit : 5
      const limit = Math.min(20, Math.max(1, rawLimit))
      const scans = await getScans(ctx.userId, { fieldId, limit })
      return JSON.stringify({ scans })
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
      const query = typeof args.query === 'string' ? args.query.trim() : ''
      if (!query) return JSON.stringify({ error: 'query is required' })
      const chunks = await retrieveRelevant(query, 3, ctx.userId)
      if (chunks.length === 0) {
        return JSON.stringify({ results: [], note: 'No relevant knowledge base entries found for this query.' })
      }
      return JSON.stringify({
        results: chunks.map(c => ({
          source: c.source_file,
          similarity: Math.round(c.similarity * 1000) / 1000,
          content: c.content,
        })),
      })
    }

    default:
      return JSON.stringify({ error: `Unknown tool: ${name}` })
  }
}
