import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useSearchParams, useLocation, type Location } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Pill, Chip, PageLoader } from '../components/ui'
import UploadCard from '../components/UploadCard'
import ScanningLoader from '../components/ScanningLoader'
import ResultCard from '../components/ResultCard'
import { useScanAnalysis } from '../hooks/useScanAnalysis'
import type { Field } from '../hooks/useScanAnalysis'
import { authFetch } from '../lib/api'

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

interface InsightRow {
  id: string
  type: 'warn' | 'info' | 'water'
  message: string
  why_text: string
  field_id: string | null
}

interface WeatherData {
  temperature: number
  humidity: number
  precipitationProbability: number
  windSpeed: number
}

interface FarmAdvisory {
  irrigationAdvice: string
  sprayAdvice: string
  alert: string | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────
/**
 * Average health_score across all fields (real DB value, set at creation and
 * updated by refresh-health). Returns null if no fields or all scores are null.
 */
function avgHealthScore(fields: Field[]): number | null {
  const valid = fields.map(f => Number(f.health_score)).filter(n => !isNaN(n) && n > 0)
  if (valid.length === 0) return null
  return Math.round(valid.reduce((s, n) => s + n, 0) / valid.length)
}

/**
 * Average delta between previous_health_score and health_score across all fields.
 * Positive = improvement, negative = decline. Returns null when no delta exists.
 */
function avgHealthDelta(fields: Field[]): number | null {
  const deltas: number[] = []
  for (const f of fields) {
    const cur = Number(f.health_score)
    const prev = Number(f.previous_health_score)
    if (!isNaN(cur) && !isNaN(prev) && prev > 0) {
      deltas.push(cur - prev)
    }
  }
  if (deltas.length === 0) return null
  return Math.round(deltas.reduce((s, d) => s + d, 0) / deltas.length)
}

/** Derive disease risk level from the most-recent 10 scans. */
function diseaseRiskLevel(scans: ScanRow[]): 'LOW' | 'MEDIUM' | 'HIGH' {
  const recent = scans.slice(0, 10)
  if (recent.length === 0) return 'LOW'
  const unhealthy = recent.filter(s => s.disease !== 'Healthy')
  const ratio = unhealthy.length / recent.length
  if (ratio === 0) return 'LOW'
  if (ratio < 0.5) return 'MEDIUM'
  return 'HIGH'
}

/** Map disease risk to a pill variant. */
function riskToPillVariant(level: 'LOW' | 'MEDIUM' | 'HIGH'): 'low' | 'medium' | 'high' {
  if (level === 'HIGH') return 'high'
  if (level === 'MEDIUM') return 'medium'
  return 'low'
}

/** Map precipitationProbability to a weather risk level. */
function weatherRiskLevel(precip: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (precip > 70) return 'HIGH'
  if (precip > 40) return 'MEDIUM'
  return 'LOW'
}

/** Color squares matching the FarmMap plot-dot pattern. */
function healthBucket(score: number | null): 'g' | 'y' | 'r' {
  if (score == null) return 'y'
  if (score >= 80) return 'g'
  if (score >= 60) return 'y'
  return 'r'
}

const INSIGHT_BG: Record<InsightRow['type'], string> = {
  warn:  'bg-rust-soft',
  info:  'bg-sky-soft',
  water: 'bg-gold-soft',
}

const INSIGHT_ICON: Record<InsightRow['type'], string> = {
  warn:  '⚠️',
  info:  '⚡',
  water: '💧',
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const location = useLocation()

  // ── Data state ────────────────────────────────────────────────────────────
  const [fields,   setFields]   = useState<Field[]>([])
  const [scans,    setScans]    = useState<ScanRow[]>([])
  const [insights, setInsights] = useState<InsightRow[]>([])
  const [weather,  setWeather]  = useState<WeatherData | null>(null)
  const [advisory, setAdvisory] = useState<FarmAdvisory | null>(null)
  const [dataLoading, setDataLoading] = useState(true)
  const [lastSynced,  setLastSynced]  = useState<Date | null>(null)

  // Welcome state — shown instead of a silent redirect when the user has no fields yet
  const [showWelcome, setShowWelcome] = useState(false)

  // Scan capture state
  const [scanKey,      setScanKey]      = useState(0)
  const [showCapture,  setShowCapture]  = useState(false)
  const [capturePreviewUrl, setCapturePreviewUrl] = useState<string | null>(null)

  const {
    selectedFieldId,
    setSelectedFieldId,
    result,
    isLoading: analyzing,
    error: analyzeError,
    handleAnalyze,
    clearResult,
  } = useScanAnalysis(fields)

  // ── Weather fetch (geolocation, silent fail) ──────────────────────────────
  const fetchWeather = useCallback(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude: lat, longitude: lon } = pos.coords
        fetch(`/api/weather?lat=${lat}&lon=${lon}`)
          .then(r => r.ok ? r.json() : null)
          .then(data => {
            if (!data) return
            setWeather(data.weather ?? null)
            setAdvisory(data.advisory ?? null)
          })
          .catch(() => {/* silent fail — weather is non-critical */})
      },
      () => {/* permission denied — skip weather */},
      { timeout: 8000 }
    )
  }, [])

  // ── Load all data on mount ────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      authFetch('/api/fields').then(r => r.ok ? r.json() : []),
      authFetch('/api/scans').then(r => r.ok ? r.json() : []),
      authFetch('/api/insights?limit=3').then(r => r.ok ? r.json() : []),
    ])
      .then(([f, s, ins]) => {
        const fieldList: Field[] = Array.isArray(f) ? f : []
        if (fieldList.length === 0) {
          setShowWelcome(true)
          return
        }
        setFields(fieldList)
        setScans(Array.isArray(s) ? s : [])
        setInsights(Array.isArray(ins) ? ins : [])
        setLastSynced(new Date())
      })
      .catch(console.error)
      .finally(() => setDataLoading(false))

    fetchWeather()
  }, [navigate, fetchWeather])

  // ── Pre-select field + open capture from ?scanFieldId=, ?openScan=1, or BottomNav state
  useEffect(() => {
    if (dataLoading) return
    const scanFieldId = searchParams.get('scanFieldId')
    if (scanFieldId) {
      setSelectedFieldId(scanFieldId)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: open capture in response to URL param
      setShowCapture(true)
      return
    }
    // /scan redirect and BottomNav both land here with openScan signal
    const openScanParam = searchParams.get('openScan')
    const locState = location.state as (Location['state'] & { openScan?: boolean }) | null
    if (openScanParam === '1' || locState?.openScan) {
      setShowCapture(true)
      // Clear both the query param and location state so navigating back doesn't re-trigger
      window.history.replaceState({}, '', '/dashboard')
    }
  }, [searchParams, location.state, dataLoading, setSelectedFieldId])

  // ── Re-fetch scans after a successful analysis ────────────────────────────
  useEffect(() => {
    if (!result) return
    authFetch('/api/scans')
      .then(r => r.ok ? r.json() : [])
      .then(s => setScans(Array.isArray(s) ? s : []))
      .catch(console.error)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronous state updates after an async result are correct here
    setScanKey(k => k + 1)
    setLastSynced(new Date())
    // Revoke the capture preview URL — analysis is complete
    setCapturePreviewUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
  }, [result])

  // ── Derived values ────────────────────────────────────────────────────────
  const healthScore = avgHealthScore(fields)
  const healthDelta = avgHealthDelta(fields)
  const diseaseRisk = diseaseRiskLevel(scans)
  const wRisk       = weather ? weatherRiskLevel(weather.precipitationProbability) : null

  const firstName = user?.email?.split('@')[0] ?? 'Farmer'
  const greetingHour = new Date().getHours()
  const greeting =
    greetingHour < 12 ? 'Good morning' :
    greetingHour < 17 ? 'Good afternoon' : 'Good evening'

  const lastSyncedLabel = useMemo(() => {
    if (!lastSynced) return null
    // eslint-disable-next-line react-hooks/purity -- Date.now() inside useMemo is stable per memo invocation
    const diff = Math.round((Date.now() - lastSynced.getTime()) / 60_000)
    if (diff < 1) return 'just now'
    return `${diff} min ago`
  }, [lastSynced])

  const unseenInsights = insights.filter(i => i.type === 'warn').length

  // Build the field-selector label for the scan UI, e.g. "Field A — Tomato"
  const selectedField = fields.find(f => f.id === selectedFieldId)
  const fieldLabel = selectedField
    ? `${selectedField.name}${selectedField.crop ? ` — ${selectedField.crop}` : ''}`
    : fields[0]
    ? `${fields[0].name}${fields[0].crop ? ` — ${fields[0].crop}` : ''}`
    : undefined

  // Wrap handleAnalyze to also capture the preview URL for the loader
  const handleAnalyzeWithPreview = (file: File) => {
    if (capturePreviewUrl) URL.revokeObjectURL(capturePreviewUrl)
    setCapturePreviewUrl(URL.createObjectURL(file))
    return handleAnalyze(file)
  }

  if (dataLoading) return <PageLoader />

  // ── Welcome screen — no fields yet, explain what to do ──────────────────────
  if (showWelcome) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center px-6 pb-24">
        <div className="w-full max-w-sm space-y-6 text-center">
          {/* Brand mark */}
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-moss flex items-center justify-center shadow-md">
              <span className="text-paper-card text-2xl font-bold leading-none">🌿</span>
            </div>
            <h1 className="font-display text-[24px] font-semibold text-ink">Welcome to FarmLens AI</h1>
            <p className="font-sans text-sm text-ink-soft leading-relaxed">
              Before we can track your crop health, you need to add at least one field.
              Fields let us keep your scan history and health scores organised by plot.
            </p>
          </div>

          {/* Steps preview */}
          <div className="bg-paper-card border border-line rounded-2xl p-4 text-left space-y-3">
            {[
              { num: '1', text: 'Name your field (e.g. "North Block")' },
              { num: '2', text: 'Pick your crop type' },
              { num: '3', text: 'Scan your first crop photo' },
            ].map(step => (
              <div key={step.num} className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full bg-moss-soft text-moss-deep font-mono text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                  {step.num}
                </span>
                <span className="font-sans text-[13px] text-ink">{step.text}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => navigate('/field-setup')}
            className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
          >
            Set up my first field →
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper pb-24">

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="px-5 pt-5 pb-3 flex items-center justify-between">
        {/* Brand mark */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-moss flex items-center justify-center flex-shrink-0">
            <span className="text-paper-card text-[11px] font-bold leading-none">F</span>
          </div>
          <span className="font-display text-[15px] font-semibold text-ink tracking-tight">
            FarmLens AI
          </span>
        </div>

        {/* Icon buttons */}
        <div className="flex items-center gap-3.5">
          {/* Notification bell — badge driven by real warn-type insights */}
          <button
            type="button"
            onClick={() => navigate('/insights')}
            aria-label="Insights & alerts"
            className="relative w-8 h-8 rounded-full bg-paper-card border border-line flex items-center justify-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            🔔
            {unseenInsights > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rust border-[1.5px] border-paper"
                aria-label={`${unseenInsights} alerts`}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/field-setup')}
            aria-label="Add field"
            className="w-8 h-8 rounded-full bg-paper-card border border-line flex items-center justify-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            ⚙️
          </button>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            aria-label="Profile"
            className="w-8 h-8 rounded-full bg-paper-card border border-line flex items-center justify-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            👤
          </button>
        </div>
      </div>

      {/* ── Greeting ─────────────────────────────────────────────────────── */}
      <div className="px-5 pb-4">
        <h1 className="font-display text-[22px] font-semibold text-ink">
          👋 {greeting}, {firstName}
        </h1>
        <p className="font-sans text-xs text-ink-soft mt-0.5">
          {fields.length} field{fields.length !== 1 ? 's' : ''}
          {lastSyncedLabel ? ` · last synced ${lastSyncedLabel}` : ''}
        </p>
      </div>

      {/* ── AI Farm Health hero card (dark moss) ─────────────────────────── */}
      <div className="px-5 mb-4">
        <div
          className="relative bg-moss-deep rounded-[22px] p-5 overflow-hidden"
          style={{ backgroundImage: 'radial-gradient(circle at 100% 0%, rgba(255,255,255,.07), transparent 60%)' }}
        >
          {/* Decorative ring */}
          <div className="absolute -right-8 -bottom-8 w-36 h-36 rounded-full border-[14px] border-white/5 pointer-events-none" />

          <div className="flex items-start justify-between">
            <p className="font-mono text-[10.5px] uppercase tracking-widest text-paper/60">
              AI Farm Health
            </p>
            {healthDelta !== null && (
              <span className="font-mono text-[11px] bg-white/10 text-[#C9E6A8] px-2.5 py-1 rounded-full">
                {healthDelta >= 0 ? `↑ ${healthDelta}` : `↓ ${Math.abs(healthDelta)}`} pts from yesterday
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2 mt-2.5">
            <span className="font-display text-[54px] font-semibold leading-none text-paper-card">
              {healthScore !== null ? healthScore : '—'}
            </span>
            <span className="font-display text-xl text-paper/50">/100</span>
          </div>

          {healthScore === null && (
            <button
              type="button"
              onClick={() => setShowCapture(true)}
              className="mt-3 inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-[#C9E6A8] underline underline-offset-2 focus-visible:outline-none"
            >
              📸 Scan your first crop to see your farm health score →
            </button>
          )}
        </div>
      </div>

      {/* ── Risk grid (real data) ─────────────────────────────────────────── */}
      <div className="px-5 grid grid-cols-2 gap-3 mb-4">

        {/* Satellite Health — health_score computed from real scans */}
        <div className="bg-paper-card border border-line rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 mb-2">
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
              🛰 Field Health
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-line overflow-hidden mb-1.5">
            <div
              className="h-full rounded-full bg-moss transition-all duration-500"
              style={{ width: healthScore != null ? `${healthScore}%` : '0%' }}
            />
          </div>
          <span className="font-display text-lg font-semibold text-ink">
            {healthScore != null ? `${healthScore}%` : '—'}
          </span>
        </div>

        {/* Disease Risk — derived from real recent scans */}
        <div className="bg-paper-card border border-line rounded-2xl p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-2">
            🌱 Disease Risk
          </p>
          <Pill variant={riskToPillVariant(diseaseRisk)}>{diseaseRisk}</Pill>
          <p className="font-sans text-[11px] text-ink-soft mt-1.5">
            {diseaseRisk === 'LOW'    ? 'Stable across fields' :
             diseaseRisk === 'MEDIUM' ? 'Some issues detected' :
                                        'Multiple alerts active'}
          </p>
        </div>

        {/* Weather Risk — real from Open-Meteo via geolocation */}
        <div className="bg-paper-card border border-line rounded-2xl p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-2">
            🌦 Weather Risk
          </p>
          {wRisk ? (
            <>
              <Pill variant={riskToPillVariant(wRisk)}>{wRisk}</Pill>
              <p className="font-sans text-[11px] text-ink-soft mt-1.5">
                {weather!.precipitationProbability >= 60
                  ? 'Rain expected tomorrow'
                  : `Rain: ${weather!.precipitationProbability}% chance`}
              </p>
            </>
          ) : (
            <p className="font-sans text-[11px] text-ink-soft">
              Allow location for weather data
            </p>
          )}
        </div>

        {/* Irrigation — real from farm advisory */}
        <div className="bg-paper-card border border-line rounded-2xl p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-2">
            💧 Irrigation
          </p>
          {advisory ? (
            <>
              <p className="font-display text-[14.5px] font-semibold text-ink leading-tight">
                {advisory.irrigationAdvice.toLowerCase().includes('delay') ||
                 advisory.irrigationAdvice.toLowerCase().includes('not') ||
                 advisory.irrigationAdvice.toLowerCase().includes('no need')
                  ? 'Not needed'
                  : 'Required'}
              </p>
              <p className="font-sans text-[11px] text-ink-soft mt-1">
                {advisory.irrigationAdvice.split(' — ')[1] ?? (weather ? `Humidity ${weather.humidity}%` : '')}
              </p>
            </>
          ) : (
            <p className="font-sans text-[11px] text-ink-soft">
              Allow location for advisory
            </p>
          )}
        </div>
      </div>

      {/* ── Farm Map preview (real field data) ───────────────────────────── */}
      <div className="px-5 mb-1">
        <div className="flex items-center mb-2.5">
          <span className="font-display text-[14px] font-semibold text-ink-soft">
            🗺 Interactive Farm Map
          </span>
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="ml-auto font-mono text-[10px] uppercase tracking-widest text-moss font-semibold"
          >
            Open
          </button>
        </div>
        <div className="bg-paper-card border border-line rounded-2xl p-4">
          {fields.slice(0, 3).map((field, idx) => {
            const bucket = healthBucket(field.health_score)
            const dotColors = {
              g: 'bg-moss',
              y: 'bg-gold',
              r: 'bg-rust',
            }
            return (
              <div
                key={field.id}
                className={`flex items-center justify-between py-2 ${
                  idx > 0 ? 'border-t border-dashed border-line' : ''
                }`}
              >
                <div>
                  <p className="font-sans text-[12.5px] font-semibold text-ink">{field.name}</p>
                  <p className="font-sans text-[10.5px] text-ink-soft">
                   {field.crop}
                   {field.acreage ? ` · ${field.acreage} ac` : ''}
                 </p>
                </div>
                {/* Plot dot grid — uniform colour per real health bucket */}
                <div className="flex gap-1">
                  {[0, 1, 2, 3].map(i => (
                    <div
                      key={i}
                      className={`w-3.5 h-3.5 rounded-[4px] ${dotColors[bucket]}`}
                    />
                  ))}
                </div>
              </div>
            )
          })}
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="w-full mt-3 font-mono text-[10.5px] text-moss border border-dashed border-line rounded-xl py-2 text-center"
          >
            View full map →
          </button>
        </div>
      </div>

      {/* ── AI Insights (real from /api/insights, 3 most recent) ─────────── */}
      <div className="px-5 mt-4 mb-1">
        <div className="flex items-center mb-2.5">
          <span className="font-display text-[14px] font-semibold text-ink-soft">AI Insights</span>
          <button
            type="button"
            onClick={() => navigate('/insights')}
            className="ml-auto font-mono text-[10px] uppercase tracking-widest text-moss font-semibold"
          >
            See all
          </button>
        </div>

        {insights.length === 0 ? (
          <div className="bg-paper-card border border-line rounded-2xl p-4 text-center">
            <p className="font-sans text-sm text-ink-soft">No insights yet.</p>
            <button
              type="button"
              onClick={() => navigate('/insights')}
              className="font-mono text-[10px] text-moss mt-1"
            >
              Generate insights →
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {insights.slice(0, 3).map(insight => (
              <div
                key={insight.id}
                className="bg-paper-card border border-line rounded-2xl px-3.5 py-3 flex items-start gap-2.5"
              >
                <div className={`w-7 h-7 rounded-lg flex-shrink-0 flex items-center justify-center text-[12px] ${INSIGHT_BG[insight.type]}`}>
                  {INSIGHT_ICON[insight.type]}
                </div>
                <div className="min-w-0">
                  <p className="font-sans text-[12.5px] text-ink leading-snug">{insight.message}</p>
                  <p className="font-sans text-[10.5px] text-ink-soft mt-0.5 leading-tight">
                    {insight.why_text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Scan capture CTA / flow ───────────────────────────────────────── */}
      <div className="px-5 mt-4 mb-1">
        {!showCapture ? (
          /* Collapsed CTA — single green button */
          <div className="bg-paper-card border border-line rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-[15px] font-semibold text-ink">Scan a crop</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowCapture(true)}
              className="w-full bg-moss text-paper-card font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
            >
              📸 Start new scan
            </button>
          </div>
        ) : (
          /* Expanded scan flow — full-bleed camera UI */
          <div className="space-y-3" key={scanKey}>
            {/* Field selector chips above the camera */}
            {fields.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {fields.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedFieldId(f.id)}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
                  >
                    <Chip active={selectedFieldId === f.id}>{f.name}</Chip>
                  </button>
                ))}
              </div>
            )}

            {/* Camera viewfinder (capture) or analyzing overlay */}
            {analyzing ? (
              <ScanningLoader previewUrl={capturePreviewUrl ?? undefined} />
            ) : (
              <UploadCard
                onAnalyze={handleAnalyzeWithPreview}
                fieldLabel={fieldLabel}
                onClose={() => { setShowCapture(false); clearResult() }}
              />
            )}

            {analyzeError && (
              <div className="bg-rust-soft border border-line rounded-xl p-3">
                <p className="font-sans text-sm text-rust font-medium">{analyzeError}</p>
                <p className="font-sans text-xs text-ink-soft mt-1">Please try a different image.</p>
              </div>
            )}
            {result && <ResultCard result={result} />}
          </div>
        )}
      </div>

      {/* ── Recent Scans — horizontal chip scroll (real scans) ───────────── */}
      <div className="mt-4 mb-1">
        <div className="flex items-center px-5 mb-2.5">
          <span className="font-display text-[14px] font-semibold text-ink-soft">Recent Scans</span>
          <button
            type="button"
            onClick={() => navigate('/history')}
            className="ml-auto font-mono text-[10px] uppercase tracking-widest text-moss font-semibold"
          >
            See all
          </button>
        </div>

        {scans.length === 0 ? (
          <div className="px-5">
            <div className="bg-paper-card border border-line rounded-2xl p-4 text-center">
              <p className="font-sans text-sm text-ink-soft">No scans yet. Start a scan above.</p>
            </div>
          </div>
        ) : (
          <div className="flex gap-2.5 px-5 overflow-x-auto pb-1 scrollbar-hide">
              {scans.slice(0, 8).map(scan => {
                const isHealthy = scan.disease === 'Healthy'
                // Resolve crop name from associated field (fall back to disease name)
                const linkedField = fields.find(f => f.id === scan.field_id)
                const chipLabel = linkedField?.crop ?? (isHealthy ? 'Healthy' : scan.disease.split(' ')[0])
                // Gradient thumbnail: green tones for healthy, rust tones for disease
                const thumbGradient = isHealthy
                  ? 'linear-gradient(135deg,#6B7F4B,#42562F)'
                  : 'linear-gradient(135deg,#C07060,#7A3828)'
                const statLabel = isHealthy
                  ? `${scan.confidence}% healthy`
                  : scan.disease.split(' ').slice(0, 2).join(' ')
                return (
                  <button
                    key={scan.id}
                    type="button"
                    onClick={() => navigate('/history')}
                    className="flex-shrink-0 w-[108px] bg-paper-card border border-line rounded-2xl p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
                  >
                    {/* Gradient thumbnail matching mock style */}
                    <div
                      className="h-14 rounded-xl mb-2"
                      style={{ background: thumbGradient }}
                    />
                    <p className="font-sans text-[12px] font-semibold text-ink truncate">
                      {chipLabel}
                    </p>
                    <p className={`font-sans text-[10.5px] mt-0.5 ${isHealthy ? 'text-moss' : 'text-rust'}`}>
                      {statLabel}
                    </p>
                  </button>
                )
              })}
            </div>
        )}
      </div>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="text-center px-5 pt-6 pb-2">
        <p className="font-mono text-[10px] text-ink-soft">FarmLens AI</p>
      </footer>

    </div>
  )
}
