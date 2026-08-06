import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, SignalChip } from '../components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
  health_score: number | null
  previous_health_score: number | null
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Bucket a health_score into a display tier.
 * These thresholds are for simulated scores only — not real NDVI data.
 */
function healthBucket(score: number | null): 'healthy' | 'watch' | 'alert' {
  if (score == null) return 'watch'
  if (score >= 80) return 'healthy'
  if (score >= 60) return 'watch'
  return 'alert'
}

const BUCKET_CLASSES = {
  healthy: { dot: 'bg-moss',      cell: 'bg-moss-soft',  text: 'text-moss-deep',  label: 'Healthy' },
  watch:   { dot: 'bg-gold',      cell: 'bg-gold-soft',  text: 'text-gold',       label: 'Watch'   },
  alert:   { dot: 'bg-rust',      cell: 'bg-rust-soft',  text: 'text-rust',       label: 'Alert'   },
}

/**
 * Generate a small grid of colored cells for a field.
 * Mostly the bucket color, with 1-2 cells varied slightly for visual texture.
 * This is purely decorative — no real per-cell data exists.
 */
function makePlotCells(score: number | null, count = 8): ('healthy' | 'watch' | 'alert')[] {
  const bucket = healthBucket(score)
  const cells: ('healthy' | 'watch' | 'alert')[] = Array(count).fill(bucket)
  // Add 1-2 adjacent-tier cells for texture (deterministic based on score)
  if (score != null && count > 3) {
    const variation = score % 3 // deterministic 0/1/2
    if (variation === 0 && bucket === 'healthy') cells[2] = 'watch'
    if (variation === 1 && bucket === 'healthy') cells[5] = 'watch'
    if (variation === 0 && bucket === 'watch')   cells[1] = 'alert'
    if (variation === 2 && bucket === 'watch')   cells[6] = 'healthy'
  }
  return cells
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function FarmMap() {
  const navigate = useNavigate()

  const [fields, setFields] = useState<Field[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedField, setSelectedField] = useState<Field | null>(null)
  const [refreshing, setRefreshing] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/fields', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setFields(Array.isArray(data) ? data : []))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const handleRefreshHealth = async (field: Field) => {
    setRefreshing(field.id)
    try {
      const res = await fetch(`/api/fields/${field.id}/refresh-health`, {
        method: 'POST',
        headers: authHeaders(),
      })
      if (res.ok) {
        const updated = await res.json()
        setFields(prev =>
          prev.map(f =>
            f.id === field.id
              ? { ...f, health_score: updated.health_score, previous_health_score: updated.previous_health_score }
              : f
          )
        )
        // Update the selected panel too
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
            <h1 className="font-display text-3xl font-semibold text-ink">Farm Map</h1>
            <p className="font-sans text-sm text-ink-soft mt-1">
              Field health overview — scores are simulated, not real satellite data
            </p>
          </div>
          <SignalChip icon="🛰" label="Simulated" className="mt-6" />
        </div>

        {/* ── Legend ───────────────────────────────────────────────────── */}
        <Card padding="p-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
            Legend
          </p>
          <div className="flex flex-wrap gap-4">
            {(['healthy', 'watch', 'alert'] as const).map(b => (
              <div key={b} className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${BUCKET_CLASSES[b].dot}`} />
                <span className="font-sans text-xs text-ink-soft">
                  {BUCKET_CLASSES[b].label}
                  {b === 'healthy' ? ' (≥80)' : b === 'watch' ? ' (60–79)' : ' (<60)'}
                </span>
              </div>
            ))}
            <span className="font-mono text-[10px] text-ink-soft">(score out of 100)</span>
          </div>
        </Card>

        {/* ── Field grid ───────────────────────────────────────────────── */}
        {fields.length === 0 ? (
          <Card>
            <p className="font-sans text-sm text-ink-soft text-center py-6">
              No fields yet.{' '}
              <button
                type="button"
                onClick={() => navigate('/field-setup')}
                className="text-moss underline"
              >
                Add a field
              </button>
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map(field => {
              const bucket = healthBucket(field.health_score)
              const classes = BUCKET_CLASSES[bucket]
              const cells = makePlotCells(field.health_score)
              const isSelected = selectedField?.id === field.id

              return (
                <button
                  key={field.id}
                  type="button"
                  onClick={() => setSelectedField(isSelected ? null : field)}
                  className={`text-left w-full rounded-2xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                    isSelected ? 'border-moss-soft bg-paper-card' : 'border-line bg-paper-card'
                  }`}
                >
                  <div className="p-4">
                    {/* Plot grid — decorative; no real per-cell data */}
                    <div className="grid grid-cols-4 gap-1 mb-3" aria-hidden="true">
                      {cells.map((cellBucket, i) => (
                        <div
                          key={i}
                          className={`h-6 rounded-md ${BUCKET_CLASSES[cellBucket].cell}`}
                        />
                      ))}
                    </div>

                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-sans font-semibold text-sm text-ink">{field.name}</p>
                        <p className="font-mono text-[10px] text-ink-soft mt-0.5">{field.crop}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={`font-display text-xl font-semibold ${classes.text}`}>
                          {field.health_score != null ? field.health_score : '—'}
                        </span>
                        <span className={`font-mono text-[9px] uppercase tracking-widest ${classes.text}`}>
                          {classes.label}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Field detail bottom panel ─────────────────────────────────────── */}
      {selectedField && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-ink/20"
            onClick={() => setSelectedField(null)}
            aria-hidden="true"
          />

          {/* Sliding panel */}
          <div className="fixed bottom-0 left-0 right-0 z-10 bg-paper-card border-t border-line rounded-t-3xl px-5 pt-5 pb-8 max-w-2xl mx-auto">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1">
                  Field detail
                </p>
                <h2 className="font-display text-2xl font-semibold text-ink">
                  {selectedField.name}
                </h2>
                <p className="font-sans text-sm text-ink-soft mt-0.5">
                  {selectedField.crop}
                  {selectedField.acreage != null ? ` · ${selectedField.acreage} ac` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedField(null)}
                className="font-mono text-[11px] text-ink-soft mt-1"
                aria-label="Close panel"
              >
                ✕
              </button>
            </div>

            {/* Score row */}
            <div className="flex items-center gap-3 mb-5">
              {(() => {
                const b = healthBucket(selectedField.health_score)
                const c = BUCKET_CLASSES[b]
                return (
                  <>
                    <span className={`font-display text-4xl font-semibold ${c.text}`}>
                      {selectedField.health_score != null ? selectedField.health_score : '—'}
                    </span>
                    <div>
                      <p className={`font-mono text-[11px] uppercase tracking-widest ${c.text}`}>
                        {c.label}
                      </p>
                      <SignalChip icon="🛰" label="Simulated score" className="mt-1" />
                    </div>
                  </>
                )
              })()}

              <button
                type="button"
                onClick={() => handleRefreshHealth(selectedField)}
                disabled={refreshing === selectedField.id}
                className="ml-auto font-mono text-[11px] uppercase tracking-widest text-ink-soft border border-line rounded-xl px-3 py-2 disabled:opacity-50"
              >
                {refreshing === selectedField.id ? 'Refreshing…' : '↻ Refresh'}
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => navigate(`/fields/${selectedField.id}`)}
                className="flex-1 border border-moss text-moss font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
              >
                View full detail
              </button>
              <button
                type="button"
                onClick={() => navigate(`/dashboard?scanFieldId=${selectedField.id}`)}
                className="flex-1 bg-moss text-paper-card font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
              >
                📸 Scan this field
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
