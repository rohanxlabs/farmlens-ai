import express from 'express'
import rateLimit from 'express-rate-limit'
import type { ChatMessage } from '../services/groq'
import { chatCompletionWithTools } from '../services/groq'
import type { AuthedRequest } from '../middleware/auth'
import { requireAuth } from '../middleware/auth'
import logger from '../services/logger'
import { getRateLimitStore } from '../services/rateLimitStore'
import { sanitizeChemicalAdviceText } from '../services/aiSafetyFilter'
import { validateCoordinates } from '../services/coordinates'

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

    const body = typeof req.body === 'object' && req.body !== null
      ? req.body as { lat?: unknown; lon?: unknown }
      : {}
    const { lat, lon } = body
    const coordinates = validateCoordinates(lat, lon)
    if (coordinates.status === 'invalid') {
      return res.status(400).json({ error: coordinates.message })
    }
    const latNum = coordinates.status === 'valid' ? coordinates.lat : undefined
    const lonNum = coordinates.status === 'valid' ? coordinates.lon : undefined

    const authedReq = req as AuthedRequest
    const userId = authedReq.user!.id

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `You are an AI Farm Advisor for crop-health decision support. Clearly distinguish observations from uncertain candidate diagnoses.

You have access to the following tools to fetch real data for this user:
- get_field_health: retrieves health scores and crop details for the user's fields
- get_recent_scans: retrieves recent disease scan results for the user's crops
- get_weather_forecast: retrieves current weather and 7-day forecast for the user's location
- search_knowledge_base: searches curated references for non-chemical cultural and IPM management information with source filenames

Before answering questions about the user's fields, crops, diseases, or local weather, call the relevant tool. For disease-management questions, search the knowledge base and cite source filenames when evidence is returned. Do not provide pesticide or other chemical product names, dosages, mixing instructions, spray schedules, or harvest intervals, even if they appear in user history or reference material. For those requests, explain that FarmLens does not provide chemical application advice and recommend a local agricultural extension specialist.

Keep responses concise (2-4 sentences), practical, and farmer-friendly. Do not present an AI candidate as a confirmed diagnosis.`
      },
      ...sanitisedHistory,
      {
        role: 'user',
        content: String(message).slice(0, MAX_CONTENT_LENGTH)
      }
    ]

    const reply = await chatCompletionWithTools(messages, { userId, lat: latNum, lon: lonNum })
    res.json({ reply: sanitizeChemicalAdviceText(reply) })
  } catch (err) {
    logger.error({ err }, 'Chat error')
    res.status(500).json({ error: 'Chat failed' })
  }
})

export default router
