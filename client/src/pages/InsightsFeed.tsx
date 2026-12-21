import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chip, PageLoader } from '../components/ui'
import { authFetch } from '../lib/api'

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
function insightIcon(type: InsightRow['type']): string {
  if (type === 'warn')  return '⚠️'
  if (type === 'water') return '💧'
  return '⚡'
}

const ICON_BG: Record<InsightRow['type'], string> = {
  warn:  'bg-rust-soft',
  info:  'bg-sky-soft',
  water: 'bg-gold-soft',
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1)  return 'just now'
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

function isThisWeek(iso: string): boolean {
  if (isToday(iso)) return false
  const diff = Date.now() - new Date(iso).getTime()
  return diff < 7 * 24 * 60 * 60 * 1000
}

// A filter is either a type keyword or a field id (prefixed with 'field:')
type BuiltinFilter = 'All' | 'Alerts' | 'Weather' | 'Irrigation'

// ── Component ──────────────────────────────────────────────────────────────────
export default function InsightsFeed() {
  const navigate = useNavigate()

  const [insights,   setInsights]   = useState<InsightRow[]>([])
  const [fields,     setFields]     = useState<Field[]>([])
  const [loading,    setLoading]    = useState(true)
  const [generating, setGenerating] = useState(false)
  const [filter,     setFilter]     = useState<string>('All') // BuiltinFilter | 'field:<id>'
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // Cached geolocation coords — used to pass real weather to generate
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null)

  // ── Geo on mount (non-blocking) ──────────────────────────────────────────
  useEffect(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      pos => setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => {/* permission denied — generate will use neutral defaults */},
      { timeout: 8000 }
    )
  }, [])

  // ── Data fetch ──────────────────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    const [ins, flds] = await Promise.all([
      authFetch('/api/insights').then(r => r.ok ? r.json() : []),
      authFetch('/api/fields').then(r => r.ok ? r.json() : []),
    ])
    setInsights(Array.isArray(ins)  ? ins  : [])
    setFields  (Array.isArray(flds) ? flds : [])
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- setLoading called in finally(), not synchronously
    fetchAll().catch(console.error).finally(() => setLoading(false))
  }, [fetchAll])

  // ── Generate — now passes real lat/lon when available ─────────────────────
  const handleGenerate = async () => {
    setGenerating(true)
    try {
      await authFetch('/api/insights/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(coords ?? {}),
      })
      await fetchAll()
    } catch (e) {
      console.error('Failed to generate insights', e)
    } finally {
      setGenerating(false)
    }
  }

  // ── Client-side filtering ──────────────────────────────────────────────────
  const filtered = useMemo(() => {
    if (filter === 'All') return insights
    if (filter === 'Alerts')     return insights.filter(i => i.type === 'warn')
    if (filter === 'Weather')    return insights.filter(i => i.type === 'info')
    if (filter === 'Irrigation') return insights.filter(i => i.type === 'water')
    // Field filter: 'field:<id>'
    if (filter.startsWith('field:')) {
      const id = filter.slice(6)
      return insights.filter(i => i.field_id === id)
    }
    return insights
  }, [insights, filter])

  // ── Group: Today / This week / Earlier ─────────────────────────────────────
  const todayItems    = filtered.filter(i => isToday(i.created_at))
  const thisWeekItems = filtered.filter(i => isThisWeek(i.created_at))
  const earlierItems  = filtered.filter(i => !isToday(i.created_at) && !isThisWeek(i.created_at))

  // Field name lookup
  const fieldName = (id: string | null) =>
    fields.find(f => f.id === id)?.name ?? null

  const toggleExpand = (id: string) =>
    setExpandedId(prev => prev === id ? null : id)

  // ── Loading state ────────────────────────────────────────────────────────
  if (loading) return <PageLoader />

  return (
    <div
      className="min-h-screen pb-28"
      style={{
        background: 'radial-gradient(circle at 10% 0%, rgba(92, 130, 91, 0.07), transparent 30%), #F3F0E7',
      }}
    >

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-5 pt-5 pb-1">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          aria-label="Back to dashboard"
          className="w-9 h-9 rounded-full flex items-center justify-center text-sm flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss transition-colors duration-200"
          style={{ background: 'rgba(255,255,255,0.65)', border: '1px solid rgba(23,59,42,0.10)' }}
        >
          ←
        </button>
        <h1 className="font-display text-[19px] font-semibold text-ink flex-1">AI Insights</h1>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          aria-label={generating ? 'Refreshing insights' : 'Refresh insights'}
          className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss disabled:opacity-40 transition-colors duration-200"
          style={{ background: 'rgba(255,255,255,0.65)', border: '1px solid rgba(23,59,42,0.10)' }}
        >
          <span
            className="font-mono text-[13px]"
            style={{
              color: '#173B2A',
              display: 'inline-block',
              animation: generating ? 'spin 1s linear infinite' : 'none',
            }}
          >↻</span>
        </button>
      </div>

      {/* ── Filter chips — horizontal scroll, no wrap ─────────────────────── */}
      <div className="flex gap-2 px-5 py-4 overflow-x-auto scrollbar-hide">
        {(['All', 'Alerts', 'Weather', 'Irrigation'] as BuiltinFilter[]).map(opt => (
          <button
            key={opt}
            type="button"
            onClick={() => setFilter(opt)}
            className="flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
          >
            <Chip active={filter === opt}>{opt}</Chip>
          </button>
        ))}
        {/* Per-field filter chips — real field names from /api/fields */}
        {fields.map(f => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(`field:${f.id}`)}
            className="flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
          >
            <Chip active={filter === `field:${f.id}`}>{f.name}</Chip>
          </button>
        ))}
      </div>

      {/* ── Empty state ──────────────────────────────────────────────────── */}
      {insights.length === 0 ? (
        <div className="px-5">
          <div className="card p-6 text-center space-y-3">
            <p className="font-sans text-sm text-ink-soft">
              No insights yet. Generate your first batch to get started.
            </p>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="font-sans font-semibold text-sm px-6 py-2.5 rounded-xl disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep transition-all duration-200"
              style={{ background: '#173B2A', color: '#FBFAF5' }}
            >
              {generating ? 'Generating…' : 'Generate insights'}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-5">
          <div className="card p-5 text-center">
            <p className="font-sans text-sm text-ink-soft">No insights match the current filter.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {todayItems.length > 0 && (
            <InsightGroup
              label="Today"
              items={todayItems}
              expandedId={expandedId}
              toggleExpand={toggleExpand}
              fieldName={fieldName}
              fields={fields}
              navigate={navigate}
            />
          )}
          {thisWeekItems.length > 0 && (
            <InsightGroup
              label="This week"
              items={thisWeekItems}
              expandedId={expandedId}
              toggleExpand={toggleExpand}
              fieldName={fieldName}
              fields={fields}
              navigate={navigate}
            />
          )}
          {earlierItems.length > 0 && (
            <InsightGroup
              label="Earlier"
              items={earlierItems}
              expandedId={expandedId}
              toggleExpand={toggleExpand}
              fieldName={fieldName}
              fields={fields}
              navigate={navigate}
            />
          )}
        </div>
      )}

    </div>
  )
}

// ── InsightGroup ──────────────────────────────────────────────────────────────
function InsightGroup({
  label,
  items,
  expandedId,
  toggleExpand,
  fieldName,
  fields,
  navigate,
}: {
  label: string
  items: InsightRow[]
  expandedId: string | null
  toggleExpand: (id: string) => void
  fieldName: (id: string | null) => string | null
  fields: Field[]
  navigate: ReturnType<typeof useNavigate>
}) {
  return (
    <section>
      {/* Group label with trailing rule */}
      <div className="flex items-center gap-2 mx-5 mb-2.5">
        <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft whitespace-nowrap">
          {label}
        </span>
        <div className="flex-1 h-px bg-line" />
      </div>

      <div className="space-y-2.5">
        {items.map(insight => {
          const isExpanded = expandedId === insight.id
          const tag = fieldName(insight.field_id)
          const fieldObj = fields.find(f => f.id === insight.field_id)

          return (
            <div
              key={insight.id}
              className="mx-5 card overflow-hidden transition-colors duration-200"
              style={{ borderColor: isExpanded ? 'rgba(23,59,42,0.18)' : 'rgba(23,59,42,0.10)' }}
            >
              {/* ── Compact header row ─────────────────────────────────── */}
              <button
                type="button"
                onClick={() => toggleExpand(insight.id)}
                aria-expanded={isExpanded}
                aria-controls={`insight-detail-${insight.id}`}
                className="w-full flex items-start gap-2.5 p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                {/* Icon badge with type-coloured background */}
                <div className={`w-7 h-7 rounded-[9px] flex-shrink-0 flex items-center justify-center text-[13px] ${ICON_BG[insight.type]}`}>
                  {insightIcon(insight.type)}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-sans text-[12.5px] font-semibold text-ink leading-snug">
                    {insight.message}
                  </p>
                  {/* Meta row: field tag + time */}
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    {tag ? (
                      <span className="font-mono text-[9px] bg-moss-soft text-moss px-1.5 py-0.5 rounded-lg">
                        {tag}
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] bg-moss-soft text-moss px-1.5 py-0.5 rounded-lg">
                        All fields
                      </span>
                    )}
                    <span className="font-mono text-[9px] text-ink-soft">
                      {relativeTime(insight.created_at)}
                    </span>
                  </div>
                </div>

                {/* Chevron */}
                <span
                  className="font-mono text-[11px] text-ink-soft flex-shrink-0 mt-0.5 inline-block transition-transform duration-200"
                  style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  aria-hidden="true"
                >
                  ▾
                </span>
              </button>

              {/* ── Expanded detail panel ──────────────────────────────── */}
              {isExpanded && (
                <div
                  id={`insight-detail-${insight.id}`}
                  className="border-t bg-paper-card px-3.5 pb-3.5 pt-3"
                  style={{ paddingLeft: '3.25rem', borderColor: 'rgba(23,59,42,0.07)' }}
                >
                  {/* Why text */}
                  <p className="font-sans text-[12px] text-ink-soft leading-relaxed mb-2.5">
                    {insight.why_text}
                  </p>

                  {/* Signal chips */}
                  {insight.signals.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      {insight.signals.map(sig => (
                        <span
                          key={sig}
                          className="font-mono text-[9.5px] bg-paper-card border border-line text-ink px-2.5 py-1 rounded-full"
                        >
                          {sig}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Heuristic rule signal strength (not a calibrated probability) */}
                  <div className="flex items-center gap-2 mb-3">
                    <div className="flex-1 h-[5px] rounded-full bg-line overflow-hidden">
                      <div
                        className="h-full rounded-full bg-moss transition-all duration-500"
                        style={{ width: `${insight.confidence}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-ink-soft flex-shrink-0">
                      {insight.confidence}% rule signal strength
                    </span>
                  </div>

                  {/* Action buttons — real navigation targets */}
                  <div className="flex gap-2">
                    {insight.type === 'warn' && fieldObj && (
                      <button
                        type="button"
                        onClick={() => navigate(`/dashboard?scanFieldId=${fieldObj.id}`)}
                        className="font-sans text-[11px] font-semibold px-3 py-2 rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep transition-all duration-200"
                        style={{ background: '#173B2A', color: '#FBFAF5' }}
                      >
                        Scan {fieldObj.name}
                      </button>
                    )}
                    {(insight.type === 'water' || insight.type === 'info') && (
                      <button
                        type="button"
                        onClick={() => navigate('/weather')}
                        className="font-sans text-[11px] font-semibold px-3 py-2 rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep transition-all duration-200"
                        style={{ background: '#173B2A', color: '#FBFAF5' }}
                      >
                        View weather
                      </button>
                    )}
                    {fieldObj && (
                      <button
                        type="button"
                        onClick={() => navigate(`/fields/${fieldObj.id}`)}
                        className="font-sans text-[11px] font-semibold px-3 py-2 rounded-[10px] border bg-transparent text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss transition-colors duration-200"
                        style={{ borderColor: 'rgba(23,59,42,0.12)' }}
                      >
                        View field
                      </button>
                    )}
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
