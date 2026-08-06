import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, StatBox, Pill, Chip } from '../components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
}

interface ScanRow {
  id: number
  disease: string
  confidence: number
  severity: string
  affected_area: string
  pesticide: string
  dosage: string
  schedule: string
  description: string
  created_at: string
  field_id: string | null
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Returns "Month YYYY" grouping key from an ISO date string */
function monthGroup(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

function severityToPillVariant(severity: string): 'low' | 'medium' | 'high' {
  if (severity === 'High') return 'high'
  if (severity === 'Medium') return 'medium'
  return 'low'
}

type ResultFilter = 'All' | 'Alerts' | 'Healthy'

// ── Component ──────────────────────────────────────────────────────────────────
export default function ScanHistoryPage() {
  const navigate = useNavigate()

  const [fields, setFields] = useState<Field[]>([])
  const [scans, setScans] = useState<ScanRow[]>([])
  const [loading, setLoading] = useState(true)

  // Filter state
  const [fieldFilter, setFieldFilter] = useState<string>('all')
  const [resultFilter, setResultFilter] = useState<ResultFilter>('All')

  // Expand/collapse state — same pattern as ScanHistory.tsx
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const toggleExpand = (scanId: number) =>
    setExpandedId(prev => (prev === scanId ? null : scanId))

  // ── Data fetch ──────────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      fetch('/api/fields', { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
      fetch('/api/scans?limit=200', { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
    ])
      .then(([f, s]) => {
        setFields(Array.isArray(f) ? f : [])
        setScans(Array.isArray(s) ? s : [])
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  // ── Client-side filtering ───────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return scans.filter(s => {
      const byField = fieldFilter === 'all' || s.field_id === fieldFilter
      const byResult =
        resultFilter === 'All' ? true :
        resultFilter === 'Healthy' ? s.disease === 'Healthy' :
        /* Alerts */ s.disease !== 'Healthy'
      return byField && byResult
    })
  }, [scans, fieldFilter, resultFilter])

  // ── Summary stats (computed from the filtered list) ─────────────────────────
  const totalScans   = filtered.length
  const alertCount   = filtered.filter(s => s.disease !== 'Healthy').length
  const healthyRate  = totalScans === 0
    ? '—'
    : `${Math.round((filtered.filter(s => s.disease === 'Healthy').length / totalScans) * 100)}%`

  // ── Month grouping ──────────────────────────────────────────────────────────
  const grouped = useMemo(() => {
    const groups: { month: string; scans: ScanRow[] }[] = []
    for (const scan of filtered) {
      const m = monthGroup(scan.created_at)
      const last = groups[groups.length - 1]
      if (last && last.month === m) {
        last.scans.push(scan)
      } else {
        groups.push({ month: m, scans: [scan] })
      }
    }
    return groups
  }, [filtered])

  // Field name lookup
  const fieldName = (id: string | null) =>
    fields.find(f => f.id === id)?.name ?? null

  // ── Loading ─────────────────────────────────────────────────────────────────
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
            <h1 className="font-display text-3xl font-semibold text-ink">Scan History</h1>
            <p className="font-sans text-sm text-ink-soft mt-1">
              All crop scans across your fields
            </p>
          </div>
        </div>

        {/* ── Summary stats ─────────────────────────────────────────────── */}
        <Card padding="p-5">
          <div className="grid grid-cols-3 gap-4">
            <StatBox value={totalScans}  label="Total scans"  />
            <StatBox value={alertCount}  label="Alerts"       />
            <StatBox value={healthyRate} label="Healthy rate" />
          </div>
        </Card>

        {/* ── Filter chips: by field ─────────────────────────────────────── */}
        <section className="space-y-3">
          {/* Field filter */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
              Filter by field
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFieldFilter('all')}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
              >
                <Chip active={fieldFilter === 'all'}>All fields</Chip>
              </button>
              {fields.map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFieldFilter(f.id)}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
                >
                  <Chip active={fieldFilter === f.id}>{f.name}</Chip>
                </button>
              ))}
            </div>
          </div>

          {/* Result filter */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
              Filter by result
            </p>
            <div className="flex flex-wrap gap-2">
              {(['All', 'Alerts', 'Healthy'] as ResultFilter[]).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setResultFilter(opt)}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
                >
                  <Chip active={resultFilter === opt}>{opt}</Chip>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ── Grouped scan list ─────────────────────────────────────────── */}
        {filtered.length === 0 ? (
          <Card>
            <p className="font-sans text-sm text-ink-soft text-center py-6">
              No scans match the current filters.
            </p>
          </Card>
        ) : (
          <div className="space-y-6">
            {grouped.map(group => (
              <section key={group.month}>
                {/* Month divider */}
                <div className="flex items-center gap-3 mb-3">
                  <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft whitespace-nowrap">
                    {group.month}
                  </p>
                  <div className="flex-1 h-px bg-line" />
                </div>

                {/* Scans in this month */}
                <div className="space-y-2">
                  {group.scans.map(scan => {
                    const isExpanded = expandedId === scan.id
                    const tag = fieldName(scan.field_id)

                    return (
                      <div
                        key={scan.id}
                        className={`bg-paper-card rounded-2xl overflow-hidden border transition-colors ${
                          isExpanded ? 'border-moss-soft' : 'border-line'
                        }`}
                      >
                        {/* Compact row — click to expand/collapse */}
                        <button
                          type="button"
                          onClick={() => toggleExpand(scan.id)}
                          aria-expanded={isExpanded}
                          aria-controls={`hist-detail-${scan.id}`}
                          className="w-full flex justify-between items-center p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-2xl"
                        >
                          <div>
                            <p className="font-sans font-medium text-sm text-ink">
                              {scan.disease}
                            </p>
                            <p className="font-mono text-[10px] text-ink-soft mt-0.5">
                              {formatDate(scan.created_at)}
                              {tag ? ` · ${tag}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="font-mono text-xs text-ink-soft">
                              {scan.confidence}%
                            </span>
                            {scan.disease !== 'Healthy' ? (
                              <Pill variant={severityToPillVariant(scan.severity)}>
                                {scan.severity}
                              </Pill>
                            ) : (
                              <Pill variant="low">Healthy</Pill>
                            )}
                            <span
                              className="font-mono text-[11px] text-ink-soft ml-1 inline-block transition-transform"
                              style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                              aria-hidden="true"
                            >
                              ▾
                            </span>
                          </div>
                        </button>

                        {/* Expanded detail panel */}
                        {isExpanded && (
                          <div
                            id={`hist-detail-${scan.id}`}
                            className="border-t border-line px-4 pb-4 pt-3 space-y-3"
                          >
                            {scan.description && (
                              <p className="font-sans text-sm text-ink-soft leading-relaxed">
                                {scan.description}
                              </p>
                            )}

                            {scan.affected_area && (
                              <div className="flex justify-between font-sans text-sm">
                                <span className="text-ink-soft">Affected area</span>
                                <span className="text-ink font-medium">{scan.affected_area}</span>
                              </div>
                            )}

                            {(scan.pesticide || scan.dosage || scan.schedule) && (
                              <div className="bg-paper border border-line rounded-xl p-3 space-y-2">
                                <p className="font-sans text-xs font-semibold text-ink">
                                  Treatment plan
                                </p>
                                {[
                                  { label: 'Pesticide', value: scan.pesticide },
                                  { label: 'Dosage',    value: scan.dosage    },
                                  { label: 'Schedule',  value: scan.schedule  },
                                ]
                                  .filter(item => item.value)
                                  .map(item => (
                                    <div
                                      key={item.label}
                                      className="flex justify-between font-sans text-xs"
                                    >
                                      <span className="text-ink-soft">{item.label}</span>
                                      <span className="text-ink font-medium text-right max-w-[60%]">
                                        {item.value}
                                      </span>
                                    </div>
                                  ))}
                              </div>
                            )}

                            {/* Link to field detail */}
                            {scan.field_id && (
                              <button
                                type="button"
                                onClick={() => navigate(`/fields/${scan.field_id}`)}
                                className="font-mono text-[11px] text-moss underline"
                              >
                                View field →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

      </div>
    </div>
  )
}
