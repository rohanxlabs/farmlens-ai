import express from 'express'
import rateLimit from 'express-rate-limit'
import { chatCompletion, ChatMessage } from '../services/groq'

// 20 chat requests per IP per 15 minutes
const chatRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many chat requests — please wait before trying again.' }
})

const router = express.Router()

// Max history entries to prevent token bloat
const MAX_HISTORY = 20
const MAX_CONTENT_LENGTH = 2000

router.post('/', chatRateLimit, async (req, res) => {
  try {
    const { message, history = [] } = req.body

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'message is required' })
    }

    // Sanitise history: only allow user/assistant roles, cap length and count
    const sanitisedHistory = (Array.isArray(history) ? history : [])
      .filter((msg: any) => msg.role === 'user' || msg.role === 'assistant')
      .slice(-MAX_HISTORY)
      .map((msg: any) => ({
        role: msg.role as 'user' | 'assistant',
        content: String(msg.content).slice(0, MAX_CONTENT_LENGTH)
      }))

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `You are an expert AI Farm Advisor with deep knowledge of crop diseases, soil health, irrigation, seasonal farming, pest control, and organic/conventional farming practices.

Keep responses concise (2-4 sentences), practical, and farmer-friendly.

Always give actionable advice.`
      },
      ...sanitisedHistory,
      {
        role: 'user',
        content: String(message).slice(0, MAX_CONTENT_LENGTH)
      }
    ]

    const reply = await chatCompletion(messages)
    res.json({ reply })
  } catch (err) {
    console.error('Chat error:', err)
    res.status(500).json({ error: 'Chat failed' })
  }
})

export default router
