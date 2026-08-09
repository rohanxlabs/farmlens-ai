import { useState, useRef } from 'react'
import { authFetch } from '../lib/api'

interface Message {
  role: 'user' | 'assistant'
  content: string
}

const SUGGESTIONS = [
  'When should I water my crops?',
  'How to prevent fungal diseases?',
  'Best fertilizer for wheat?',
]

export default function FarmAdvisor() {
  const [messages, setMessages] = useState<Message[]>([{
    role: 'assistant',
    content: 'Hello! I am your AI Farm Advisor. Ask me anything about crops, diseases, soil, or farming practices.',
  }])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleSend = async () => {
    if (!input.trim() || isLoading) return

    const userMessage = input.trim()
    setInput('')
    setMessages(prev => {
      const next = [...prev, { role: 'user' as const, content: userMessage }]
      return next
    })
    setIsLoading(true)

    try {
      const response = await authFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage, history: messages }),
      })
      const data = await response.json()
      setMessages(prev => [...prev, { role: 'assistant', content: data.reply }])
    } catch {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: 'Sorry, I ran into an error. Please try again.' },
      ])
    } finally {
      setIsLoading(false)
      setTimeout(scrollToBottom, 50)
    }
  }

  // True once the user has sent at least one message
  const hasConversation = messages.length > 1 || isLoading

  return (
    <div
      className="w-full max-w-[850px] mx-auto"
      style={{
        background: 'rgba(255,255,255,0.60)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(255,255,255,0.68)',
        borderRadius: '20px',
        boxShadow: '0 12px 40px rgba(23,59,42,0.09)',
        overflow: 'hidden',
      }}
    >

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div
        className="flex items-center gap-2.5 px-5 py-4"
        style={{ borderBottom: '1px solid rgba(23,59,42,0.07)' }}
      >
        <div
          className="w-2 h-2 rounded-full flex-shrink-0"
          style={{ background: '#4D8058', animation: 'advisor-pulse 2.5s ease infinite' }}
          aria-hidden="true"
        />
        <div>
          <h3 className="font-display text-[15px] font-semibold text-ink leading-tight">
            Farm Intelligence Advisor
          </h3>
          <p className="font-mono text-[9px] uppercase tracking-widest text-ink-soft">
            AI · Agricultural Knowledge
          </p>
        </div>
      </div>

      {/* ── Message history — only scrollable once conversation starts ── */}
      {hasConversation ? (
        <div
          className="px-5 py-4 space-y-4"
          style={{ maxHeight: 400, overflowY: 'auto' }}
        >
          {messages.map((msg, i) => (
            <MessageRow key={i} msg={msg} />
          ))}
          {isLoading && <TypingIndicator />}
          <div ref={messagesEndRef} />
        </div>
      ) : (
        /* Initial state — no fixed height, no scroll, just the welcome bubble */
        <div className="px-5 pt-5 pb-2">
          {messages.map((msg, i) => (
            <MessageRow key={i} msg={msg} />
          ))}
        </div>
      )}

      {/* ── Suggestions + input ────────────────────────────────────────── */}
      <div className="px-5 pb-5 pt-4 space-y-3">
        {/* Suggestion chips — only shown before first user message */}
        {!hasConversation && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setInput(s)}
                className="font-sans text-[11.5px] px-3 py-1.5 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                style={{
                  border: '1px solid rgba(23,59,42,0.12)',
                  color: '#70766E',
                  background: 'rgba(255,255,255,0.50)',
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Input row */}
        <div
          className="flex gap-2 items-center pt-1"
          style={{ borderTop: '1px solid rgba(23,59,42,0.07)' }}
        >
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="Ask the Farm Advisor…"
            aria-label="Message input"
            className="
              flex-1 min-w-0
              bg-paper-card border border-[rgba(23,59,42,0.12)] rounded-xl
              px-4 py-2.5
              font-sans text-sm text-ink placeholder:text-ink-soft/70
              focus:outline-none focus:ring-2 focus:ring-moss
              hover:border-[rgba(23,59,42,0.20)]
              transition-colors duration-200
            "
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={isLoading}
            aria-label={isLoading ? 'Sending message' : 'Send message'}
            className="
              flex-shrink-0
              inline-flex items-center justify-center
              bg-moss text-paper-card font-sans font-semibold text-sm
              px-5 py-2.5 rounded-xl min-h-[44px]
              hover:bg-moss-deep hover:-translate-y-px
              disabled:opacity-50
              transition-all duration-200
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-moss-deep
            "
          >
            Send
          </button>
        </div>
      </div>

    </div>
  )
}

/* ── Sub-components ──────────────────────────────────────────────────────── */

function MessageRow({ msg }: { msg: { role: 'user' | 'assistant'; content: string } }) {
  return (
    <div className="flex items-start gap-3">
      {/* Avatar */}
      <div
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-xs"
        style={
          msg.role === 'assistant'
            ? { background: '#DCE8D8', border: '1px solid rgba(23,59,42,0.10)' }
            : { background: '#FBFAF5', border: '1px solid rgba(23,59,42,0.12)' }
        }
        aria-hidden="true"
      >
        {msg.role === 'assistant' ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3c-5 2-8 6-8 11a8 8 0 0016 0c0-5-3-9-8-11z" stroke="#173B2A" strokeWidth="1.8"/>
            <path d="M12 8v9" stroke="#173B2A" strokeWidth="1.8"/>
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="8" r="4" stroke="#70766E" strokeWidth="1.6"/>
            <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke="#70766E" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        )}
      </div>
      {/* Bubble */}
      <div
        className="rounded-[16px] px-3.5 py-2.5 max-w-[85%]"
        style={
          msg.role === 'assistant'
            ? { background: 'rgba(255,255,255,0.70)', border: '1px solid rgba(23,59,42,0.08)' }
            : { background: '#DCE8D8', border: '1px solid rgba(23,59,42,0.10)' }
        }
      >
        <p className="font-sans text-[13px] text-ink leading-relaxed">{msg.content}</p>
      </div>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex items-start gap-3">
      <div
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ background: '#DCE8D8', border: '1px solid rgba(23,59,42,0.10)' }}
        aria-hidden="true"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
          <path d="M12 3c-5 2-8 6-8 11a8 8 0 0016 0c0-5-3-9-8-11z" stroke="#173B2A" strokeWidth="1.8"/>
          <path d="M12 8v9" stroke="#173B2A" strokeWidth="1.8"/>
        </svg>
      </div>
      <div
        className="rounded-[16px] px-4 py-3 flex items-center gap-1.5"
        style={{ background: 'rgba(255,255,255,0.70)', border: '1px solid rgba(23,59,42,0.08)' }}
      >
        {[0, 0.2, 0.4].map((delay, i) => (
          <span
            key={i}
            className="w-1.5 h-1.5 rounded-full"
            style={{
              background: '#70766E',
              animation: `advisor-pulse 1.2s ease ${delay}s infinite`,
            }}
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  )
}
