import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Card, StatBox, Pill, Chip, SignalChip, TrendChart } from '../components/ui'
import UploadCard from '../components/UploadCard'
import ScanningLoader from '../components/ScanningLoader'
import ResultCard from '../components/ResultCard'
import { useScanAnalysis } from '../hooks/useScanAnalysis'
import type { Field } from '../hooks/useScanAnalysis'

// ── Types ─────────────────────────────────────────────────────────────────────
interface ScanRow {
  id: number
  disease: string
  confidence: number
  severity: string
  affected_area: string
  created_at: string
  field_id: string | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Estimated health score: average confidence of "Healthy" scans
 * minus a discount for unhealthy scans. Clearly labelled "Estimated" in the UI.
 * Returns null if there are no scans yet.
 */
function computeEstimatedHealth(scans: ScanRow[]): number | null {
  if (scans.length === 0) return null
  const healthy = scans.filter(s => s.disease === 'Healthy')
  const unhealthy = scans.filter(s => s.disease !== 'Healthy')
  const healthyAvg = healthy.length > 0
    ? healthy.reduce((sum, s) => sum + s.confidence, 0) / healthy.length
    : 0
  const unhealthyPenalty = unhealthy.length > 0
    ? (unhealthy.reduce((sum, s) => sum + s.confidence, 0) / unhealthy.length) * 0.4
    : 0
  const score = Math.max(0, Math.min(100, healthyAvg - unhealthyPenalty))
  return Math.round(score)
}

function severityToPillVariant(severity: string): 'low' | 'medium' | 'high' {
  if (severity === 'High') return 'high'
  if (severity === 'Medium') return 'medium'
  return 'low'
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [fields, setFields] = useState<Field[]>([])
  const [scans, setScans] = useState<ScanRow[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [scanKey, setScanKey] = useState(0)
  const [showCapture, setShowCapture] = useState(false)

  const {
    selectedFieldId,
    setSelectedFieldId,
    result,
    isLoading: analyzing,
    error: analyzeError,
    handleAnalyze,
    clearResult,
  } = useScanAnalysis(fields)

  // ── Load fields + scans on mount ─────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      fetch('/api/fields', { headers: authHeaders() }).then(r => r.json()),
      fetch('/api/scans',  { headers: authHeaders() }).then(r => r.json()),
    ])
      .then(([f, s]) => {
        const fieldList: Field[] = Array.isArray(f) ? f : []
        // If user has no fields, redirect to setup
        if (fieldList.length === 0) {
          navigate('/field-setup', { replace: true })
          return
        }
        setFields(fieldList)
        setScans(Array.isArray(s) ? s : [])
      })
      .catch(console.error)
      .finally(() => setDataLoading(false))
  }, [navigate])

  // ── Pre-select field + open capture when arriving via ?scanFieldId= ──────
  // e.g. from FieldDetail's "+ Scan" button
  useEffect(() => {
    const scanFieldId = searchParams.get('scanFieldId')
    if (!scanFieldId || dataLoading) return
    setSelectedFieldId(scanFieldId)
    setShowCapture(true)
  }, [searchParams, dataLoading, setSelectedFieldId])

  // Re-fetch scans after a successful analysis
  useEffect(() => {
    if (!result) return
    fetch('/api/scans', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(s => setScans(Array.isArray(s) ? s : []))
      .catch(console.error)
    setScanKey(k => k + 1)
  }, [result])

  // ── Derived data ──────────────────────────────────────────────────────────
  const healthScore = computeEstimatedHealth(scans)
  // Build confidence trend from most-recent scans (oldest→newest for chart)
  const trendPoints = [...scans].reverse().slice(-10).map(s => s.confidence)
  const firstName = user?.email?.split('@')[0] ?? 'Farmer'

  const greetingHour = new Date().getHours()
  const greeting =
    greetingHour < 12 ? 'Good morning' :
    greetingHour < 17 ? 'Good afternoon' : 'Good evening'

  // ── Loading state ─────────────────────────────────────────────────────────
  if (dataLoading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Loading…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper px-5 py-8">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* ── Greeting header ─────────────────────────────────────────── */}
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
              FarmLens Dashboard
            </p>
            <h1 className="font-display text-3xl font-semibold text-ink">
              {greeting}, {firstName}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigate('/field-setup')}
            className="font-mono text-[11px] uppercase tracking-widest text-ink-soft border border-line rounded-xl px-3 py-2 mt-1"
          >
            + Field
          </button>
        </div>

        {/* ── Health score hero card ───────────────────────────────────── */}
        <Card>
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
                Crop health
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-5xl font-semibold text-ink">
                  {healthScore !== null ? `${healthScore}%` : '—'}
                </span>
                <SignalChip icon="📊" label="Estimated" />
              </div>
              <p className="font-sans text-xs text-ink-soft mt-1">
                Derived from scan confidence — not AI-verified remote sensing
              </p>
            </div>
          </div>

          {trendPoints.length >= 2 && (
            <TrendChart points={trendPoints} height={64} className="mt-2" />
          )}

          {scans.length === 0 && (
            <p className="font-sans text-sm text-ink-soft mt-2">
              No scans yet — run your first scan to see health data.
            </p>
          )}
        </Card>

        {/* ── Risk / stats grid ────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-4">
          {/* Scan count */}
          <Card padding="p-5">
            <StatBox
              value={scans.length}
              label="Total scans"
            />
          </Card>

          {/* Fields count */}
          <Card padding="p-5">
            <StatBox
              value={fields.length}
              label="Fields managed"
            />
          </Card>

          {/* Disease detections */}
          <Card padding="p-5">
            <div className="flex flex-col items-center text-center">
              <StatBox
                value={scans.filter(s => s.disease !== 'Healthy').length}
                label="Issues found"
              />
              {scans.filter(s => s.disease !== 'Healthy').length > 0 && (
                <Pill variant="high" className="mt-2">Needs attention</Pill>
              )}
            </div>
          </Card>

          {/* Satellite / NDVI placeholder — clearly SIMULATED */}
          <Card padding="p-5">
            <div className="flex flex-col items-center text-center gap-2">
              <StatBox value="—" label="NDVI Index" />
              <SignalChip icon="🛰" label="Simulated" />
              <p className="font-mono text-[9px] uppercase tracking-widest text-ink-soft leading-tight text-center">
                No satellite data connected
              </p>
            </div>
          </Card>
        </div>

        {/* ── Scan capture CTA / flow ──────────────────────────────────── */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl font-semibold text-ink">Scan a crop</h2>
            {showCapture && (
              <button
                type="button"
                onClick={() => { setShowCapture(false); clearResult() }}
                className="font-mono text-[11px] text-ink-soft"
              >
                ✕ Close
              </button>
            )}
          </div>

          {!showCapture ? (
            <button
              type="button"
              onClick={() => setShowCapture(true)}
              className="w-full bg-moss text-paper-card font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
            >
              📸 Start new scan
            </button>
          ) : (
            <div className="space-y-4" key={scanKey}>
              {/* Field selector */}
              {fields.length > 0 && (
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
                    Tag to field
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {fields.map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFieldId(f.id)}
                        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
                      >
                        <Chip active={selectedFieldId === f.id}>
                          {f.name}
                        </Chip>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Upload card — reused as-is, wrapped in paper theme */}
              <div className="rounded-2xl overflow-hidden">
                <UploadCard onAnalyze={handleAnalyze} />
              </div>

              {analyzing && <ScanningLoader />}

              {analyzeError && (
                <Card className="border-rust-soft bg-rust-soft">
                  <p className="font-sans text-sm text-rust font-medium">{analyzeError}</p>
                  <p className="font-sans text-xs text-ink-soft mt-1">
                    Please try a different image.
                  </p>
                </Card>
              )}

              {result && <ResultCard result={result} />}
            </div>
          )}
        </Card>

        {/* ── Recent scans list ────────────────────────────────────────── */}
        <section>
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
            Recent scans
          </p>

          {scans.length === 0 ? (
            <Card>
              <p className="font-sans text-sm text-ink-soft text-center py-4">
                No scans yet. Run a scan above to get started.
              </p>
            </Card>
          ) : (
            <div className="space-y-2">
              {scans.slice(0, 10).map(scan => (
                <Card key={scan.id} padding="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-sans font-medium text-sm text-ink truncate">
                        {scan.disease}
                      </p>
                      <p className="font-mono text-[10px] text-ink-soft mt-0.5">
                        {formatDate(scan.created_at)}
                        {scan.affected_area ? ` · ${scan.affected_area}` : ''}
                        {scan.field_id && fields.find(f => f.id === scan.field_id)
                          ? ` · ${fields.find(f => f.id === scan.field_id)!.name}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-mono text-xs text-ink-soft">{scan.confidence}%</span>
                      {scan.disease !== 'Healthy' && (
                        <Pill variant={severityToPillVariant(scan.severity)}>
                          {scan.severity}
                        </Pill>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* ── Farm map link ─────────────────────────────────────────────── */}
        <button
          type="button"
          onClick={() => navigate('/map')}
          className="w-full text-left"
        >
          <Card>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
                  Farm map
                </p>
                <p className="font-sans text-sm text-ink-soft">
                  Field health overview with simulated satellite scores →
                </p>
              </div>
              <span className="font-mono text-[11px] text-moss ml-4">View →</span>
            </div>
          </Card>
        </button>

        {/* ── Insights feed link ────────────────────────────────────────── */}
        <button
          type="button"
          onClick={() => navigate('/insights')}
          className="w-full text-left"
        >
          <Card>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
                  Insights feed
                </p>
                <p className="font-sans text-sm text-ink-soft">
                  Rule-based crop advisories from scans, health scores, and weather →
                </p>
              </div>
              <span className="font-mono text-[11px] text-moss ml-4">View →</span>
            </div>
          </Card>
        </button>

        {/* ── Footer ──────────────────────────────────────────────────── */}
        <footer className="text-center pt-4 border-t border-line">
          <p className="font-mono text-[10px] text-ink-soft">FarmLens AI</p>
        </footer>

      </div>
    </div>
  )
}
