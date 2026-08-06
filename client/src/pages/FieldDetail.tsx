import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Card, StatBox, Pill, SignalChip, TrendChart } from '../components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
  created_at: string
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

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

function severityToPillVariant(severity: string): 'low' | 'medium' | 'high' {
  if (severity === 'High') return 'high'
  if (severity === 'Medium') return 'medium'
  return 'low'
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function FieldDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [field, setField] = useState<Field | null>(null)
  const [scans, setScans] = useState<ScanRow[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  // Expand/collapse state — same interaction pattern as ScanHistory.tsx
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const toggleExpand = (scanId: number) =>
    setExpandedId(prev => (prev === scanId ? null : scanId))

  useEffect(() => {
    if (!id) return

    Promise.all([
      fetch(`/api/fields/${id}`, { headers: authHeaders() }),
      fetch(`/api/scans?fieldId=${id}&limit=30`, { headers: authHeaders() }),
    ])
      .then(async ([fieldRes, scansRes]) => {
        if (fieldRes.status === 404) {
          setNotFound(true)
          return
        }
        const [fieldData, scansData] = await Promise.all([
          fieldRes.json(),
          scansRes.ok ? scansRes.json() : [],
        ])
        setField(fieldData)
        setScans(Array.isArray(scansData) ? scansData : [])
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [id])

  // ── Derived ──────────────────────────────────────────────────────────────────
  // Trend: oldest→newest confidence values (chart left→right = earlier→later)
  const trendPoints = [...scans].reverse().map(s => s.confidence)
  const latestScan = scans[0] ?? null
  const latestConfidence = latestScan?.confidence ?? null
  const latestSeverity  = latestScan?.severity  ?? null
  const daysSinceScan   = latestScan ? daysSince(latestScan.created_at) : null

  // ── Loading / error states ────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Loading…</p>
      </div>
    )
  }

  if (notFound || !field) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4">
        <p className="font-display text-2xl font-semibold text-ink">Field not found</p>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="font-sans text-sm text-moss border border-moss rounded-xl px-5 py-2"
        >
          ← Back to dashboard
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper px-5 py-8">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* ── Back + header ────────────────────────────────────────────── */}
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4 inline-flex items-center gap-1"
          >
            ← Back
          </button>
          <div className="flex items-start justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
                Field detail
              </p>
              <h1 className="font-display text-3xl font-semibold text-ink">
                {field.name}
              </h1>
              <div className="flex items-center gap-3 mt-1">
                <span className="font-sans text-sm text-ink-soft">{field.crop}</span>
                {field.acreage != null && (
                  <span className="font-mono text-[11px] text-ink-soft">{field.acreage} ac</span>
                )}
              </div>
            </div>
            {/* "+ Scan" — navigates to Dashboard with this field pre-selected via query param */}
            <button
              type="button"
              onClick={() => navigate(`/dashboard?scanFieldId=${field.id}`)}
              className="bg-moss text-paper-card font-sans font-semibold text-sm px-4 py-2 rounded-xl mt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
            >
              + Scan
            </button>
          </div>
        </div>

        {/* ── Trend chart ───────────────────────────────────────────────── */}
        <Card>
          <div className="flex items-center justify-between mb-3">
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">
              Estimated health trend
            </p>
            <SignalChip icon="📊" label="Estimated" />
          </div>

          {trendPoints.length >= 2 ? (
            <>
              <TrendChart points={trendPoints} simulated height={72} />
              <p className="font-sans text-xs text-ink-soft mt-2">
                Derived from scan confidence scores — not a continuous health metric.
              </p>
            </>
          ) : (
            <p className="font-sans text-sm text-ink-soft py-4 text-center">
              {scans.length === 0
                ? 'No scans yet — run a scan to start building a trend.'
                : 'At least two scans needed to plot a trend.'}
            </p>
          )}
        </Card>

        {/* ── Snapshot stats row ────────────────────────────────────────── */}
        {latestScan && (
          <Card padding="p-5">
            <div className="grid grid-cols-3 gap-4">
              <StatBox
                value={latestConfidence !== null ? `${latestConfidence}%` : '—'}
                label="Latest confidence"
              />
              <div className="flex flex-col items-center text-center">
                <span className="font-display text-3xl font-semibold text-ink leading-none mb-1.5">
                  {latestSeverity ?? '—'}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
                  Last severity
                </span>
                {latestSeverity && latestSeverity !== 'None' && (
                  <Pill
                    variant={severityToPillVariant(latestSeverity)}
                    className="mt-2"
                  >
                    {latestSeverity}
                  </Pill>
                )}
              </div>
              <StatBox
                value={daysSinceScan !== null ? (daysSinceScan === 0 ? 'Today' : `${daysSinceScan}d`) : '—'}
                label="Days since scan"
              />
            </div>
          </Card>
        )}

        {/* ── Scan timeline ─────────────────────────────────────────────── */}
        <section>
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
            Scan history ({scans.length})
          </p>

          {scans.length === 0 ? (
            <Card>
              <p className="font-sans text-sm text-ink-soft text-center py-6">
                No scans tagged to this field yet.
              </p>
            </Card>
          ) : (
            <div className="space-y-2">
              {scans.map(scan => {
                const isExpanded = expandedId === scan.id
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
                      aria-controls={`scan-detail-${scan.id}`}
                      className="w-full flex justify-between items-center p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-2xl"
                    >
                      <div>
                        <p className="font-sans font-medium text-sm text-ink">
                          {scan.disease}
                        </p>
                        <p className="font-mono text-[10px] text-ink-soft mt-0.5">
                          {formatDate(scan.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-mono text-xs text-ink-soft">
                          {scan.confidence}%
                        </span>
                        {scan.disease !== 'Healthy' && (
                          <Pill variant={severityToPillVariant(scan.severity)}>
                            {scan.severity}
                          </Pill>
                        )}
                        {/* Chevron — rotates when expanded */}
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
                        id={`scan-detail-${scan.id}`}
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
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}
