import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageLoader } from '../components/ui'
import { authFetch } from '../lib/api'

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
/** "Month YYYY" grouping key */
function monthGroup(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

/** "MON DD" short date label */
function shortDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()
}

/**
 * Deterministic thumbnail gradient from disease name.
 * Healthy → green tones; disease → rust/brown tones.
 */
function thumbGradient(disease: string): string {
  if (disease === 'Healthy') return 'linear-gradient(135deg,#6B7F4B,#42562F)'
  // Hash disease name to pick from a set of warm rust/gold/brown gradients
  const palettes = [
    'linear-gradient(135deg,#B5735C,#7A4636)',
    'linear-gradient(135deg,#9C8347,#6B5A2C)',
    'linear-gradient(135deg,#C07060,#7A3828)',
    'linear-gradient(135deg,#A07045,#6B4A25)',
  ]
  let h = 0
  for (let i = 0; i < disease.length; i++) h = (h * 31 + disease.charCodeAt(i)) >>> 0
  return palettes[h % palettes.length]
}

type ResultFilter = 'All' | 'Alerts' | 'Healthy'

// ── Component ──────────────────────────────────────────────────────────────────
export default function ScanHistoryPage() {
  const navigate = useNavigate()

  const [fields,  setFields]  = useState<Field[]>([])
  const [scans,   setScans]   = useState<ScanRow[]>([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [fieldFilter,  setFieldFilter]  = useState<string>('all')
  const [resultFilter, setResultFilter] = useState<ResultFilter>('All')
  const [searchQuery,  setSearchQuery]  = useState('')
  const [showSearch,   setShowSearch]   = useState(false)

  // Expand/collapse
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const toggle = (id: number) => setExpandedId(prev => prev === id ? null : id)

  // ── Data fetch ────────────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      authFetch('/api/fields').then(r => r.ok ? r.json() : []),
      authFetch('/api/scans?limit=200').then(r => r.ok ? r.json() : []),
    ])
      .then(([f, s]) => {
        setFields(Array.isArray(f) ? f : [])
        setScans(Array.isArray(s) ? s : [])
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  // ── Derived data ──────────────────────────────────────────────────────────────
  const fieldMap = useMemo(
    () => Object.fromEntries(fields.map(f => [f.id, f])),
    [fields]
  )

  // Alert count for last 30 days (real data — not all-time).
  // Memoised so the timestamp is stable across re-renders.
  const alertsLast30 = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity -- Date.now() inside useMemo is intentionally stable per render cycle
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000
    return scans.filter(
      s => s.disease !== 'Healthy' && new Date(s.created_at).getTime() >= thirtyDaysAgo
    ).length
  }, [scans])

  const healthyRate = scans.length === 0
    ? '—'
    : `${Math.round((scans.filter(s => s.disease === 'Healthy').length / scans.length) * 100)}%`

  // ── Filtered list ──────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return scans.filter(s => {
      const byField  = fieldFilter === 'all' || s.field_id === fieldFilter
      const byResult =
        resultFilter === 'All'     ? true :
        resultFilter === 'Healthy' ? s.disease === 'Healthy' :
                                     s.disease !== 'Healthy'
      const bySearch = !searchQuery.trim() ||
        s.disease.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.field_id && fieldMap[s.field_id]?.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.field_id && fieldMap[s.field_id]?.crop.toLowerCase().includes(searchQuery.toLowerCase()))
      return byField && byResult && bySearch
    })
  }, [scans, fieldFilter, resultFilter, searchQuery, fieldMap])

  // ── Month grouping ─────────────────────────────────────────────────────────────
  const grouped = useMemo(() => {
    const groups: { month: string; scans: ScanRow[] }[] = []
    for (const scan of filtered) {
      const m = monthGroup(scan.created_at)
      const last = groups[groups.length - 1]
      if (last && last.month === m) last.scans.push(scan)
      else groups.push({ month: m, scans: [scan] })
    }
    return groups
  }, [filtered])

  if (loading) return <PageLoader />

  return (
    <div className="min-h-screen bg-paper pb-24">

      {/* ── Top bar ──────────────────────────────────────────────────────────── */}
      <div className="px-5 pt-5 pb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="w-8 h-8 rounded-full bg-paper-card border border-line flex items-center justify-center text-sm flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
        >
          ←
        </button>
        <h1 className="font-display text-[19px] font-semibold text-ink flex-1">Scan History</h1>
        <button
          type="button"
          onClick={() => { setShowSearch(s => !s); setSearchQuery('') }}
          aria-label="Search scans"
          className="w-8 h-8 rounded-full bg-paper-card border border-line flex items-center justify-center text-[13px] flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
        >
          🔍
        </button>
      </div>

      {/* ── Search input (toggleable) ─────────────────────────────────────────── */}
      {showSearch && (
        <div className="px-5 pb-3">
          <input
            autoFocus
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search disease, crop, or field…"
            className="w-full bg-paper-card border border-line rounded-xl px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:border-moss"
          />
        </div>
      )}

      {/* ── Summary strip (3 stat boxes) ─────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-2 mx-5 mb-4">
        {/* Total scans — all time */}
        <div className="bg-paper-card border border-line rounded-2xl px-2 py-3 text-center">
          <p className="font-display text-[19px] font-semibold text-ink leading-none">
            {scans.length}
          </p>
          <p className="font-mono text-[8.5px] uppercase text-ink-soft mt-1.5 tracking-wide leading-tight">
            Total scans
          </p>
        </div>

        {/* Alerts in last 30 days */}
        <div className="bg-paper-card border border-line rounded-2xl px-2 py-3 text-center">
          <p className="font-display text-[19px] font-semibold leading-none" style={{ color: '#A8503A' }}>
            {alertsLast30}
          </p>
          <p className="font-mono text-[8.5px] uppercase text-ink-soft mt-1.5 tracking-wide leading-tight">
            Alerts (30d)
          </p>
        </div>

        {/* Healthy rate across all scans */}
        <div className="bg-paper-card border border-line rounded-2xl px-2 py-3 text-center">
          <p className="font-display text-[19px] font-semibold leading-none" style={{ color: '#41573A' }}>
            {healthyRate}
          </p>
          <p className="font-mono text-[8.5px] uppercase text-ink-soft mt-1.5 tracking-wide leading-tight">
            Healthy rate
          </p>
        </div>
      </div>

      {/* ── Filter chips ─────────────────────────────────────────────────────── */}
      <div className="mx-5 mb-2">

        {/* Field filter */}
        <p className="font-mono text-[9px] uppercase tracking-widest text-ink-soft mb-1.5">Field</p>
        <div className="flex gap-1.5 overflow-x-auto pb-3 scrollbar-hide">
          {[{ id: 'all', label: 'All fields' }, ...fields.map(f => ({ id: f.id, label: f.name }))].map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFieldFilter(opt.id)}
              className="flex-shrink-0 font-mono text-[10px] font-semibold px-3 py-1.5 rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              style={
                fieldFilter === opt.id
                  ? { background: '#41573A', color: '#FBF8F0', borderColor: '#41573A' }
                  : { background: '#FBF8F0', color: '#5C5847', borderColor: '#DCD5C3' }
              }
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Result filter */}
        <p className="font-mono text-[9px] uppercase tracking-widest text-ink-soft mb-1.5">Result</p>
        <div className="flex gap-1.5 overflow-x-auto pb-3 scrollbar-hide">
          {(['All', 'Alerts', 'Healthy'] as ResultFilter[]).map(opt => {
            const isActive = resultFilter === opt
            const isAlerts = opt === 'Alerts'
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setResultFilter(opt)}
                className="flex-shrink-0 font-mono text-[10px] font-semibold px-3 py-1.5 rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                style={
                  isActive && isAlerts
                    ? { background: '#A8503A', color: '#FBF8F0', borderColor: '#A8503A' }
                    : isActive
                    ? { background: '#41573A', color: '#FBF8F0', borderColor: '#41573A' }
                    : { background: '#FBF8F0', color: '#5C5847', borderColor: '#DCD5C3' }
                }
              >
                {opt}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Grouped scan list ─────────────────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <div className="mx-5 bg-paper-card border border-line rounded-2xl p-6 text-center">
          <p className="font-sans text-sm text-ink-soft">No scans match the current filters.</p>
        </div>
      ) : (
        grouped.map(group => (
          <div key={group.month}>

            {/* Month label with trailing rule */}
            <div className="flex items-center gap-2 mx-5 mt-4 mb-2.5">
              <p className="font-display text-[14px] font-semibold text-ink-soft whitespace-nowrap">
                {group.month}
              </p>
              <div className="flex-1 h-px" style={{ background: '#DCD5C3' }} />
            </div>

            {/* Scan rows */}
            {group.scans.map(scan => {
              const isExpanded = expandedId === scan.id
              const isHealthy  = scan.disease === 'Healthy'
              const field      = scan.field_id ? fieldMap[scan.field_id] : null
              // Crop label: field crop if linked, else first word of disease name
              const cropLabel  = field?.crop ?? scan.disease.split(' ')[0]

              return (
                <div key={scan.id} className="mx-5 mb-2">
                  {/* ── Compact entry row ── */}
                  <button
                    type="button"
                    onClick={() => toggle(scan.id)}
                    aria-expanded={isExpanded}
                    className="w-full bg-paper-card border border-line rounded-2xl px-3 py-2.5 flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                    style={isExpanded ? { borderColor: '#E1E8D8', borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : {}}
                  >
                    {/* Gradient thumbnail */}
                    <div
                      className="w-11 h-11 rounded-[10px] flex-shrink-0"
                      style={{ background: thumbGradient(scan.disease) }}
                    />

                    {/* Meta */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-sans text-[13px] font-semibold text-ink truncate">
                          {cropLabel}
                        </span>
                        {field && (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: '#41573A' }} />
                            <span className="font-mono text-[9.5px] text-ink-soft flex-shrink-0">{field.name}</span>
                          </>
                        )}
                      </div>
                      <p className="font-sans text-[11px] text-ink-soft mt-0.5 truncate">
                        {isHealthy ? 'No disease detected' : `${scan.disease} — ${scan.confidence}% match`}
                      </p>
                    </div>

                    {/* Right: tag + date */}
                    <div className="text-right flex-shrink-0">
                      <span
                        className="font-mono text-[9px] font-semibold px-2 py-1 rounded-[10px] inline-block"
                        style={
                          isHealthy
                            ? { background: '#E1E8D8', color: '#2E3E28' }
                            : { background: '#F0DDD4', color: '#A8503A' }
                        }
                      >
                        {isHealthy ? 'HEALTHY' : 'ALERT'}
                      </span>
                      <p className="font-mono text-[8.5px] text-ink-soft mt-1">
                        {shortDate(scan.created_at)}
                      </p>
                    </div>
                  </button>

                  {/* ── Expanded detail panel ── */}
                  {isExpanded && (
                    <div
                      className="bg-paper-card border border-line border-t-0 rounded-b-2xl px-4 pb-4 pt-3 space-y-3"
                      style={{ borderColor: '#E1E8D8' }}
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
                          <p className="font-sans text-xs font-semibold text-ink">Treatment plan</p>
                          {[
                            { label: 'Pesticide', value: scan.pesticide },
                            { label: 'Dosage',    value: scan.dosage    },
                            { label: 'Schedule',  value: scan.schedule  },
                          ]
                            .filter(item => item.value)
                            .map((item, i, arr) => (
                              <div
                                key={item.label}
                                className={`flex justify-between font-sans text-xs ${i < arr.length - 1 ? 'pb-2 border-b border-line' : ''}`}
                              >
                                <span className="text-ink-soft">{item.label}</span>
                                <span className="text-ink font-medium text-right max-w-[60%]">{item.value}</span>
                              </div>
                            ))}
                        </div>
                      )}

                      {scan.field_id && (
                        <button
                          type="button"
                          onClick={() => navigate(`/fields/${scan.field_id}`)}
                          className="font-mono text-[11px] text-moss underline focus-visible:outline-none"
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
        ))
      )}

      <div className="h-5" />
    </div>
  )
}
