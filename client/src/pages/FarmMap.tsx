import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageLoader } from '../components/ui'
import { authFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
  health_score: number | null
  previous_health_score: number | null
}

interface LatestScan {
  disease: string
  severity: string
  confidence: number
  created_at: string
}

type ViewMode = 'health' | 'risk'

// ── Helpers ────────────────────────────────────────────────────────────────────
function healthBucket(score: number | null): 'healthy' | 'watch' | 'alert' {
  if (score == null) return 'watch'
  if (score >= 80) return 'healthy'
  if (score >= 60) return 'watch'
  return 'alert'
}

/**
 * Risk bucket derived from the field's latest scan.
 * Returns 'alert' if the latest scan found disease, 'watch' if low severity,
 * 'healthy' if the last scan was Healthy. Falls back to 'watch' if no scan.
 */
function riskBucket(scan: LatestScan | null): 'healthy' | 'watch' | 'alert' {
  if (!scan) return 'watch'
  if (scan.disease === 'Healthy') return 'healthy'
  if (scan.severity === 'High') return 'alert'
  return 'watch'
}

const CELL_COLOR = {
  healthy: '#5C8A47',
  watch:   '#B8912B',
  alert:   '#A8503A',
}

const BUCKET_LABEL = {
  healthy: 'Healthy',
  watch:   'Watch',
  alert:   'Alert',
}

const BUCKET_TEXT_CLASS = {
  healthy: 'text-moss-deep',
  watch:   'text-gold',
  alert:   'text-rust',
}

const BUCKET_PILL_CLASS = {
  healthy: 'bg-moss-soft text-moss-deep',
  watch:   'bg-gold-soft text-yellow-800',
  alert:   'bg-rust-soft text-rust',
}

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function FarmMap() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [fields,        setFields]        = useState<Field[]>([])
  const [loading,       setLoading]       = useState(true)
  const [selectedField, setSelectedField] = useState<Field | null>(null)
  const [latestScan,    setLatestScan]    = useState<LatestScan | null>(null)
  const [scanLoading,   setScanLoading]   = useState(false)
  const [refreshing,    setRefreshing]    = useState<string | null>(null)
  const [fieldFilter,   setFieldFilter]   = useState<string>('all') // 'all' | field.id
  const [viewMode,      setViewMode]      = useState<ViewMode>('health')

  // ── Load fields ───────────────────────────────────────────────────────────
  useEffect(() => {
    authFetch('/api/fields')
      .then(r => r.ok ? r.json() : [])
      .then(data => setFields(Array.isArray(data) ? data : []))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  // ── Load latest scan when a field is selected ─────────────────────────────
  const loadLatestScan = useCallback(async (fieldId: string) => {
    setScanLoading(true)
    setLatestScan(null)
    try {
      const res = await authFetch(`/api/scans?fieldId=${fieldId}&limit=1`)
      if (res.ok) {
        const data = await res.json()
        const row = Array.isArray(data) ? data[0] : null
        setLatestScan(row ?? null)
      }
    } catch {
      /* non-critical — sheet still shows health score */
    } finally {
      setScanLoading(false)
    }
  }, [])

  const handleSelectField = (field: Field) => {
    if (selectedField?.id === field.id) {
      setSelectedField(null)
      setLatestScan(null)
    } else {
      setSelectedField(field)
      loadLatestScan(field.id)
    }
  }

  const handleRefreshHealth = async (field: Field) => {
    setRefreshing(field.id)
    try {
      const res = await authFetch(`/api/fields/${field.id}/refresh-health`, { method: 'POST' })
      if (res.ok) {
        const updated = await res.json()
        setFields(prev => prev.map(f =>
          f.id === field.id
            ? { ...f, health_score: updated.health_score, previous_health_score: updated.previous_health_score }
            : f
        ))
        setSelectedField(prev =>
          prev?.id === field.id
            ? { ...prev, health_score: updated.health_score, previous_health_score: updated.previous_health_score }
            : prev
        )
      }
    } catch (e) {
      console.error('Failed to refresh health score', e)
    } finally {
      setRefreshing(null)
    }
  }

  // ── Derived ───────────────────────────────────────────────────────────────
  const farmName = user?.email?.split('@')[0] ?? 'Farm'
  // For risk view on the grid: health_score < 60 → alert, < 80 → watch, else healthy
  // This is the best we can do without fetching all latest scans upfront.
  // When a field is selected we load the real latest scan and use that for the sheet.
  const riskBucketFromScore = (score: number | null): 'healthy' | 'watch' | 'alert' =>
    healthBucket(score) // identical thresholds — reuse

  const visibleFields = fieldFilter === 'all'
    ? fields
    : fields.filter(f => f.id === fieldFilter)

  if (loading) return <PageLoader />

  return (
    <div className="relative flex flex-col" style={{ minHeight: '100dvh', background: '#33452C' }}>

      {/* ── Floating top bar ─────────────────────────────────────────────── */}
      <div className="absolute top-4 left-0 right-0 z-20 flex items-center gap-2.5 px-4">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          aria-label="Back"
          className="w-9 h-9 rounded-full flex items-center justify-center text-sm flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          style={{ background: 'rgba(251,248,240,.95)', border: '1px solid #DCD5C3', boxShadow: '0 4px 12px rgba(0,0,0,.18)' }}
        >
          ←
        </button>
        <div
          className="flex-1 px-3.5 py-2 font-display text-[15px] font-semibold text-ink"
          style={{ background: 'rgba(251,248,240,.95)', borderRadius: 20, boxShadow: '0 4px 12px rgba(0,0,0,.18)' }}
        >
          🗺 {farmName}'s Farm · {fields.length} field{fields.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* ── Field filter chips ────────────────────────────────────────────── */}
      <div
        className="absolute left-0 right-0 z-20 flex gap-2 overflow-x-auto px-4 scrollbar-hide"
        style={{ top: 68 }}
      >
        {/* All fields chip */}
        <button
          type="button"
          onClick={() => setFieldFilter('all')}
          className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-mono text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-soft"
          style={
            fieldFilter === 'all'
              ? { background: '#41573A', color: '#FBF8F0', boxShadow: '0 4px 12px rgba(0,0,0,.18)' }
              : { background: 'rgba(251,248,240,.95)', color: '#5C5847', boxShadow: '0 4px 12px rgba(0,0,0,.12)' }
          }
        >
          <span className="w-2 h-2 rounded-full bg-paper-card opacity-70 inline-block" />
          All fields
        </button>

        {/* Per-field chips — dot colour from real health bucket */}
        {fields.map(f => {
          const b = viewMode === 'health' ? healthBucket(f.health_score) : 'watch'
          const active = fieldFilter === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFieldFilter(active ? 'all' : f.id)}
              className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-mono text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-soft"
              style={
                active
                  ? { background: '#41573A', color: '#FBF8F0', boxShadow: '0 4px 12px rgba(0,0,0,.18)' }
                  : { background: 'rgba(251,248,240,.95)', color: '#5C5847', boxShadow: '0 4px 12px rgba(0,0,0,.12)' }
              }
            >
              <span
                className="w-2 h-2 rounded-full inline-block flex-shrink-0"
                style={{ background: CELL_COLOR[b] }}
              />
              {f.name}
            </button>
          )
        })}
      </div>

      {/* ── Health / Risk toggle ──────────────────────────────────────────── */}
      <div
        className="absolute left-4 right-4 z-20 flex p-1 rounded-2xl"
        style={{ top: 116, background: 'rgba(251,248,240,.95)', boxShadow: '0 4px 12px rgba(0,0,0,.15)' }}
      >
        {(['health', 'risk'] as ViewMode[]).map(mode => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            className="flex-1 py-2 text-center font-mono text-[11px] font-semibold rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss transition-colors"
            style={
              viewMode === mode
                ? { background: '#41573A', color: '#FBF8F0' }
                : { color: '#5C5847' }
            }
          >
            {mode === 'health' ? 'Health view' : 'Risk view'}
          </button>
        ))}
      </div>

      {/* ── Map canvas — scrollable field blocks ─────────────────────────── */}
      <div
        className="flex-1 overflow-y-auto scrollbar-hide px-4 pb-72"
        style={{ paddingTop: 168 }}
      >
        {/* Schematic disclaimer — shown once at the top of the map */}
        {fields.length > 0 && (
          <div
            className="mb-4 px-3 py-2 rounded-xl flex items-start gap-2"
            style={{ background: 'rgba(0,0,0,.25)' }}
          >
            <span className="text-paper/70 text-[11px] mt-px flex-shrink-0">ⓘ</span>
            <p className="font-sans text-[10.5px] leading-snug" style={{ color: 'rgba(241,237,227,.75)' }}>
              Schematic view — cells represent relative acreage, not geographic position.
              Health scores are derived from your scan history.
            </p>
          </div>
        )}

        {fields.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <p className="font-sans text-sm text-paper/60">No fields yet.</p>
            <button
              type="button"
              onClick={() => navigate('/field-setup')}
              className="font-mono text-[11px] uppercase tracking-widest text-paper-card bg-moss px-4 py-2.5 rounded-xl"
            >
              + Add a field
            </button>
          </div>
        ) : (
          visibleFields.map(field => {
            // Cell colour: health view uses scan-derived health_score; risk view uses same
            // score-derived bucket for unselected fields (real scan risk loaded on select)
            const bucket = viewMode === 'health'
              ? healthBucket(field.health_score)
              : riskBucketFromScore(field.health_score)
            const isSelected = selectedField?.id === field.id

            // Number of plot cells scales with acreage (min 6, max 18)
            const cellCount = field.acreage != null
              ? Math.min(18, Math.max(6, Math.round(Number(field.acreage) * 4)))
              : 12

            return (
              <div key={field.id} className="mb-6">
                {/* Field label row */}
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-mono text-[10.5px] tracking-widest uppercase" style={{ color: 'rgba(241,237,227,.85)' }}>
                    {field.name} · {field.crop}
                  </span>
                  <div className="flex-1 h-px" style={{ background: 'rgba(241,237,227,.2)' }} />
                  {field.acreage != null && (
                    <span className="font-mono text-[10px]" style={{ color: 'rgba(241,237,227,.6)' }}>
                      {field.acreage} ac
                    </span>
                  )}
                </div>

                {/* Plot grid — each cell represents a portion of the field */}
                <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
                  {Array.from({ length: cellCount }).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectField(field)}
                      aria-label={`${field.name} plot ${i + 1}`}
                      className="relative focus-visible:outline-none rounded-md"
                      style={{ aspectRatio: '1', background: CELL_COLOR[bucket] }}
                    >
                      {isSelected && i === 0 && (
                        <span
                          className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-paper-card"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* ── Floating legend ───────────────────────────────────────────────── */}
      <div
        className="absolute z-20 rounded-xl p-2.5"
        style={{
          bottom: selectedField ? 260 : 100,
          right: 16,
          background: 'rgba(251,248,240,.95)',
          boxShadow: '0 4px 12px rgba(0,0,0,.15)',
          transition: 'bottom .25s ease',
        }}
      >
        {(['healthy', 'watch', 'alert'] as const).map(b => (
          <div key={b} className="flex items-center gap-1.5 mb-1.5 last:mb-0">
            <span className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0" style={{ background: CELL_COLOR[b] }} />
            <span className="font-sans text-[10px] text-ink-soft">{BUCKET_LABEL[b]}</span>
          </div>
        ))}
      </div>

      {/* ── Bottom sheet — shown when a field is selected ─────────────────── */}
      {selectedField && (() => {
        const b = viewMode === 'health'
          ? healthBucket(selectedField.health_score)
          : riskBucket(latestScan)
        const lastDays = latestScan ? daysSince(latestScan.created_at) : null
        const diseaseRisk = latestScan
          ? (latestScan.disease === 'Healthy' ? 'Low' : latestScan.severity === 'High' ? 'High' : 'Med')
          : '—'

        return (
          <>
            {/* Backdrop — tap to close */}
            <div
              className="fixed inset-0 z-30"
              style={{ background: 'transparent' }}
              onClick={() => { setSelectedField(null); setLatestScan(null) }}
              aria-hidden="true"
            />

            {/* Sheet */}
            <div
              className="fixed left-0 right-0 bottom-0 z-40 max-w-2xl mx-auto"
              style={{
                background: '#FBF8F0',
                borderRadius: '24px 24px 0 0',
                boxShadow: '0 -12px 30px rgba(0,0,0,.2)',
                padding: '10px 20px 24px',
                paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
              }}
            >
              {/* Handle */}
              <div className="w-9 h-1 rounded-full bg-line mx-auto mb-3.5" />

              {/* Sheet header */}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h2 className="font-display text-[18px] font-semibold text-ink">
                    {selectedField.name}
                  </h2>
                  <p className="font-sans text-[11.5px] text-ink-soft mt-0.5">
                    {selectedField.crop}
                    {latestScan && !scanLoading
                      ? ` · scanned ${lastDays === 0 ? 'today' : `${lastDays}d ago`}`
                      : selectedField.acreage != null ? ` · ${selectedField.acreage} ac` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`font-mono text-[10px] font-semibold px-2.5 py-1 rounded-full ${BUCKET_PILL_CLASS[b]}`}>
                    {BUCKET_LABEL[b].toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setSelectedField(null); setLatestScan(null) }}
                    className="font-mono text-[11px] text-ink-soft ml-1"
                    aria-label="Close"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Stats grid — all real data */}
              <div className="grid grid-cols-3 gap-2 mb-3.5">
                {/* Health score from field.health_score (computed from scans) */}
                <div className="bg-paper border border-line rounded-xl p-2.5 text-center">
                  <div className={`font-display text-[16px] font-semibold ${BUCKET_TEXT_CLASS[healthBucket(selectedField.health_score)]}`}>
                    {selectedField.health_score != null ? `${selectedField.health_score}%` : '—'}
                  </div>
                  <div className="font-mono text-[8.5px] uppercase text-ink-soft mt-0.5">Health</div>
                </div>

                {/* Disease risk from latest real scan */}
                <div className="bg-paper border border-line rounded-xl p-2.5 text-center">
                  <div className="font-display text-[16px] font-semibold text-ink">
                    {scanLoading ? '…' : diseaseRisk}
                  </div>
                  <div className="font-mono text-[8.5px] uppercase text-ink-soft mt-0.5">Disease risk</div>
                </div>

                {/* Days since last scan from real scan created_at */}
                <div className="bg-paper border border-line rounded-xl p-2.5 text-center">
                  <div className="font-display text-[16px] font-semibold text-ink">
                    {scanLoading ? '…' : lastDays === null ? '—' : lastDays === 0 ? 'Today' : `${lastDays}d`}
                  </div>
                  <div className="font-mono text-[8.5px] uppercase text-ink-soft mt-0.5">Last scan</div>
                </div>
              </div>

              {/* Refresh score link + source disclosure */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="font-sans text-[9.5px] text-ink-soft leading-tight max-w-[55%]">
                  Score derived from scan history — not satellite/NDVI data
                </p>
                <button
                  type="button"
                  onClick={() => handleRefreshHealth(selectedField)}
                  disabled={refreshing === selectedField.id}
                  className="font-mono text-[10px] text-ink-soft disabled:opacity-40 focus-visible:outline-none flex-shrink-0"
                >
                  {refreshing === selectedField.id ? 'Refreshing…' : '↻ Recalculate from scans'}
                </button>
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate(`/fields/${selectedField.id}`)}
                  className="flex-1 py-3 rounded-xl font-sans text-[12.5px] font-semibold text-ink border border-line bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                >
                  View full detail
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/dashboard?scanFieldId=${selectedField.id}`)}
                  className="flex-1 py-3 rounded-xl font-sans text-[12.5px] font-semibold text-paper-card bg-moss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
                >
                  📸 Scan this field
                </button>
              </div>
            </div>
          </>
        )
      })()}
    </div>
  )
}
