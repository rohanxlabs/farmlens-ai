import { useState, useEffect, useRef } from 'react'
import { authFetch } from '../lib/api'
import { Input, Button } from '../components/ui'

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    if (!input.trim() || isLoading) return

    const userMessage = input.trim()
    setInput('')
    setMessages(prev => [...prev, { role: 'user', content: userMessage }])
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
    }
  }

  return (
    <div className="bg-paper-card border border-line rounded-2xl overflow-hidden flex flex-col" style={{ height: 480 }}>

      {/* Header */}
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-line flex-shrink-0">
        {/* Live indicator dot */}
        <span className="w-2 h-2 rounded-full bg-moss flex-shrink-0" aria-hidden="true"
          style={{ animation: 'advisor-pulse 2s ease infinite' }} />
        <h3 className="font-display text-base font-semibold text-ink">AI Farm Advisor</h3>
        <style>{`
          @keyframes advisor-pulse { 0%,100%{opacity:1} 50%{opacity:.35} }
        `}</style>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className="flex items-start gap-3">
            {/* Avatar */}
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-sm ${
                msg.role === 'assistant' ? 'bg-moss-soft' : 'bg-paper border border-line'
              }`}
              aria-hidden="true"
            >
              {msg.role === 'assistant' ? '🌿' : '🧑‍🌾'}
            </div>
            {/* Bubble */}
            <div
              className={`rounded-2xl px-4 py-3 max-w-[85%] ${
                msg.role === 'assistant'
                  ? 'bg-paper border border-line'
                  : 'bg-moss-soft'
              }`}
            >
              <p className="font-sans text-sm text-ink leading-relaxed">{msg.content}</p>
            </div>
          </div>
        ))}

        {/* Typing indicator */}
        {isLoading && (
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-moss-soft flex items-center justify-center flex-shrink-0 text-sm" aria-hidden="true">🌿</div>
            <div className="bg-paper border border-line rounded-2xl px-4 py-3 flex items-center gap-1.5">
              {[0, 0.2, 0.4].map((delay, i) => (
                <span
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-ink-soft"
                  style={{ animation: `advisor-pulse 1.2s ease ${delay}s infinite` }}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="flex-shrink-0 border-t border-line px-5 py-4 space-y-3">
        {/* Suggestion chips — only shown before first user message */}
        {messages.length <= 1 && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setInput(s)}
                className="font-sans text-xs px-3 py-1.5 rounded-full border border-line text-ink-soft bg-paper hover:bg-moss-soft hover:border-moss hover:text-moss-deep transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <Input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="Ask the AI Farm Advisor…"
            aria-label="Message input"
            className="flex-1"
          />
          <Button
            onClick={handleSend}
            disabled={isLoading}
            aria-label={isLoading ? 'Sending message' : 'Send message'}
          >
            Send
          </Button>
        </div>
      </div>

    </div>
  )
}
