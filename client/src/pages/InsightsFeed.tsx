import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, Chip, SignalChip } from '../components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────
interface InsightRow {
  id: string
  field_id: string | null
  type: 'warn' | 'info' | 'water'
  message: string
  why_text: string
  signals: string[]
  confidence: number
  created_at: string
}

interface Field {
  id: string
  name: string
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function insightIcon(type: InsightRow['type']) {
  if (type === 'warn')  return '⚠️'
  if (type === 'water') return '💧'
  return 'ℹ️'
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1)  return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24)  return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

function isToday(iso: string): boolean {
  const d = new Date(iso)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() &&
         d.getMonth()    === now.getMonth()    &&
         d.getDate()     === now.getDate()
}

type TypeFilter = 'All' | 'Alerts' | 'Weather' | 'Irrigation'

const TYPE_FILTER_MAP: Record<TypeFilter, InsightRow['type'] | null> = {
  All:        null,
  Alerts:     'warn',
  Weather:    'info',
  Irrigation: 'water',
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function InsightsFeed() {
  const navigate = useNavigate()

  const [insights, setInsights] = useState<InsightRow[]>([])
  const [fields,   setFields]   = useState<Field[]>([])
  const [loading,   setLoading]   = useState(true)
  const [generating, setGenerating] = useState(false)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All')

  // Expand/collapse — same pattern as ScanHistory.tsx
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const toggleExpand = (id: string) =>
    setExpandedId(prev => (prev === id ? null : id))

  // ── Data fetch ──────────────────────────────────────────────────────────────
  const fetchAll = async () => {
    const [ins, flds] = await Promise.all([
      fetch('/api/insights', { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
      fetch('/api/fields',   { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
    ])
    setInsights(Array.isArray(ins)  ? ins  : [])
    setFields  (Array.isArray(flds) ? flds : [])
  }

  useEffect(() => {
    fetchAll().catch(console.error).finally(() => setLoading(false))
  }, [])

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      // POST without lat/lon — weather-neutral defaults will be used server-side;
      // if the user's browser can provide coords we could pass them, but that
      // requires a permissions prompt which is out of scope this tier.
      await fetch('/api/insights/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({}),
      })
      await fetchAll()
    } catch (e) {
      console.error('Failed to generate insights', e)
    } finally {
      setGenerating(false)
    }
  }

  // ── Client-side filtering ───────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const target = TYPE_FILTER_MAP[typeFilter]
    if (!target) return insights
    return insights.filter(i => i.type === target)
  }, [insights, typeFilter])

  // ── Group by Today / Earlier ────────────────────────────────────────────────
  const todayItems    = filtered.filter(i => isToday(i.created_at))
  const earlierItems  = filtered.filter(i => !isToday(i.created_at))

  // Field name lookup
  const fieldName = (id: string | null) =>
    fields.find(f => f.id === id)?.name ?? null

  // ── Loading state ───────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Loading…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper px-5 py-8">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="flex items-start justify-between">
          <div>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2 inline-flex items-center gap-1"
            >
              ← Dashboard
            </button>
            <h1 className="font-display text-3xl font-semibold text-ink">Insights</h1>
            <p className="font-sans text-sm text-ink-soft mt-1">
              Rule-based advisories derived from scans, field health, and weather
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="bg-moss text-paper-card font-sans font-semibold text-xs px-4 py-2.5 rounded-xl mt-6 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
          >
            {generating ? 'Generating…' : '↻ Refresh'}
          </button>
        </div>

        {/* ── Filter chips ─────────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2">
          {(['All', 'Alerts', 'Weather', 'Irrigation'] as TypeFilter[]).map(opt => (
            <button
              key={opt}
              type="button"
              onClick={() => setTypeFilter(opt)}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
            >
              <Chip active={typeFilter === opt}>{opt}</Chip>
            </button>
          ))}
        </div>

        {/* ── Empty state ──────────────────────────────────────────────── */}
        {insights.length === 0 ? (
          <Card>
            <div className="text-center py-8 space-y-3">
              <p className="font-sans text-sm text-ink-soft">
                No insights yet. Generate your first batch to get started.
              </p>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating}
                className="bg-moss text-paper-card font-sans font-semibold text-sm px-6 py-2.5 rounded-xl disabled:opacity-50"
              >
                {generating ? 'Generating…' : 'Generate insights'}
              </button>
            </div>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <p className="font-sans text-sm text-ink-soft text-center py-6">
              No insights match the current filter.
            </p>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Today */}
            {todayItems.length > 0 && (
              <InsightGroup label="Today" items={todayItems} expandedId={expandedId} toggleExpand={toggleExpand} fieldName={fieldName} />
            )}
            {/* Earlier */}
            {earlierItems.length > 0 && (
              <InsightGroup label="Earlier" items={earlierItems} expandedId={expandedId} toggleExpand={toggleExpand} fieldName={fieldName} />
            )}
          </div>
        )}

      </div>
    </div>
  )
}

// ── InsightGroup sub-component ────────────────────────────────────────────────
function InsightGroup({
  label,
  items,
  expandedId,
  toggleExpand,
  fieldName,
}: {
  label: string
  items: InsightRow[]
  expandedId: string | null
  toggleExpand: (id: string) => void
  fieldName: (id: string | null) => string | null
}) {
  return (
    <section>
      {/* Day divider */}
      <div className="flex items-center gap-3 mb-3">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft whitespace-nowrap">
          {label}
        </p>
        <div className="flex-1 h-px bg-line" />
      </div>

      <div className="space-y-2">
        {items.map(insight => {
          const isExpanded = expandedId === insight.id
          const tag = fieldName(insight.field_id)

          return (
            <div
              key={insight.id}
              className={`bg-paper-card rounded-2xl overflow-hidden border transition-colors ${
                isExpanded ? 'border-moss-soft' : 'border-line'
              }`}
            >
              {/* Compact row */}
              <button
                type="button"
                onClick={() => toggleExpand(insight.id)}
                aria-expanded={isExpanded}
                aria-controls={`insight-detail-${insight.id}`}
                className="w-full flex items-start gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-2xl"
              >
                <span className="text-lg flex-shrink-0 mt-0.5" aria-hidden="true">
                  {insightIcon(insight.type)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-sans font-medium text-sm text-ink">
                    {insight.message}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    {tag && (
                      <span className="font-mono text-[10px] text-ink-soft">{tag}</span>
                    )}
                    <span className="font-mono text-[10px] text-ink-soft">
                      {relativeTime(insight.created_at)}
                    </span>
                  </div>
                </div>
                <span
                  className="font-mono text-[11px] text-ink-soft ml-1 flex-shrink-0 inline-block transition-transform mt-1"
                  style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  aria-hidden="true"
                >
                  ▾
                </span>
              </button>

              {/* Expanded detail panel */}
              {isExpanded && (
                <div
                  id={`insight-detail-${insight.id}`}
                  className="border-t border-line px-4 pb-4 pt-3 space-y-3"
                >
                  {/* Why text */}
                  <p className="font-sans text-sm text-ink-soft leading-relaxed">
                    {insight.why_text}
                  </p>

                  {/* Signal chips */}
                  {insight.signals.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {insight.signals.map(sig => (
                        <SignalChip
                          key={sig}
                          icon={sig.split(' ')[0]}
                          label={sig.split(' ').slice(1).join(' ')}
                        />
                      ))}
                    </div>
                  )}

                  {/* Confidence bar */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
                        Confidence
                      </span>
                      <span className="font-mono text-xs text-ink-soft">
                        {insight.confidence}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-line rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-moss transition-all duration-500"
                        style={{ width: `${insight.confidence}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
