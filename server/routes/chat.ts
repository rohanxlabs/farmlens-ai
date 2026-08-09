import express from 'express'
import rateLimit from 'express-rate-limit'
import type { ChatMessage } from '../services/groq'
import { chatCompletionWithTools } from '../services/groq'
import type { AuthedRequest } from '../middleware/auth'
import { requireAuth } from '../middleware/auth'
import logger from '../services/logger'
import { getRateLimitStore } from '../services/rateLimitStore'

const rateLimitStore = getRateLimitStore();

// 20 chat requests per IP per 15 minutes (unauthenticated layer)
const chatRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  message: { error: 'Too many chat requests — please wait before trying again.' }
})

// 20 chat requests per authenticated user per 15 minutes (authenticated layer)
const chatUserRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  keyGenerator: (req) => (req as AuthedRequest).user?.id ?? req.ip ?? 'unknown',
  // User ID is not an IP address — disable the IPv6 IP-based validation warning
  validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
  message: { error: 'Too many chat requests — please wait before trying again.' }
})

const router = express.Router()

// Max history entries to prevent token bloat
const MAX_HISTORY = 20
const MAX_CONTENT_LENGTH = 2000

router.post('/', chatRateLimit, requireAuth, chatUserRateLimit, async (req, res) => {
  try {
    const { message, history = [] } = req.body

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'message is required' })
    }

    // Sanitise history: only allow user/assistant roles, cap length and count
    const sanitisedHistory = (Array.isArray(history) ? history as unknown[] : [])
      .filter((msg): msg is { role: string; content: unknown } =>
        typeof msg === 'object' && msg !== null && 'role' in msg &&
        ((msg as { role: unknown }).role === 'user' || (msg as { role: unknown }).role === 'assistant')
      )
      .slice(-MAX_HISTORY)
      .map(msg => ({
        role: msg.role as 'user' | 'assistant',
        content: String(msg.content).slice(0, MAX_CONTENT_LENGTH)
      }))

    const { lat, lon } = req.body as { lat?: unknown; lon?: unknown }
    const latNum = typeof lat === 'number' ? lat : undefined
    const lonNum = typeof lon === 'number' ? lon : undefined

    const authedReq = req as AuthedRequest
    const userId = authedReq.user!.id

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `You are an expert AI Farm Advisor with deep knowledge of crop diseases, soil health, irrigation, seasonal farming, pest control, and organic/conventional farming practices.

You have access to the following tools to fetch real data for this user:
- get_field_health: retrieves health scores and crop details for the user's fields
- get_recent_scans: retrieves recent disease scan results for the user's crops
- get_weather_forecast: retrieves current weather and 7-day forecast for the user's location
- search_knowledge_base: searches a curated agricultural knowledge base for treatment protocols, fungicide programmes, safe dosing, IPM strategies, and resistance management guides

Before answering any question about the user's specific fields, crops, diseases, or local weather, call the relevant tool to get accurate data rather than guessing or giving generic advice. When answering questions about treatment options, fungicide dosing, or disease management, call search_knowledge_base first to ground your answer in reference information. When you use search_knowledge_base results, cite the source file names in your response so the user can verify the information.

Keep responses concise (2-4 sentences), practical, and farmer-friendly. Always give actionable advice.`
      },
      ...sanitisedHistory,
      {
        role: 'user',
        content: String(message).slice(0, MAX_CONTENT_LENGTH)
      }
    ]

    const reply = await chatCompletionWithTools(messages, { userId, lat: latNum, lon: lonNum })
    res.json({ reply })
  } catch (err) {
    logger.error({ err }, 'Chat error')
    res.status(500).json({ error: 'Chat failed' })
  }
})

export default router
