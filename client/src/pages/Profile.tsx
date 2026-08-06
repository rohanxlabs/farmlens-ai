import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Card, StatBox, Toggle } from '../components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────
interface UserSettings {
  user_id: string
  disease_alerts: boolean
  weather_warnings: boolean
  irrigation_reminders: boolean
  units: 'metric' | 'imperial'
  language: string
}

interface Field {
  id: string
  acreage: number | null
}

interface ScanRow {
  id: number
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function Profile() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  const [settings,      setSettings]      = useState<UserSettings | null>(null)
  const [fields,        setFields]        = useState<Field[]>([])
  const [scans,         setScans]         = useState<ScanRow[]>([])
  const [dataLoading,   setDataLoading]   = useState(true)
  const [savingKey,     setSavingKey]     = useState<string | null>(null)

  // ── Load all data on mount ──────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      fetch('/api/settings', { headers: authHeaders() }).then(r => r.ok ? r.json() : null),
      fetch('/api/fields',   { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
      fetch('/api/scans?limit=200', { headers: authHeaders() }).then(r => r.ok ? r.json() : []),
    ])
      .then(([s, f, sc]) => {
        setSettings(s)
        setFields(Array.isArray(f) ? f : [])
        setScans(Array.isArray(sc) ? sc : [])
      })
      .catch(console.error)
      .finally(() => setDataLoading(false))
  }, [])

  // ── Persist a settings change immediately on toggle ─────────────────────────
  const patchSetting = async (key: keyof Omit<UserSettings, 'user_id'>, value: unknown) => {
    if (!settings) return
    // Optimistic update
    setSettings(prev => prev ? { ...prev, [key]: value } : prev)
    setSavingKey(key)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ [key]: value }),
      })
      if (res.ok) {
        const updated = await res.json()
        setSettings(updated)
      }
    } catch (e) {
      console.error('Failed to save setting', e)
    } finally {
      setSavingKey(null)
    }
  }

  const handleLogOut = () => {
    signOut()
    navigate('/')
  }

  // ── Derived stats ──────────────────────────────────────────────────────────
  const fieldCount   = fields.length
  const scanCount    = scans.length
  const totalAcreage = fields.reduce((sum, f) => sum + (f.acreage ?? 0), 0)

  const avatarLetter = (user?.email ?? 'F')[0].toUpperCase()

  if (dataLoading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Loading…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper px-5 py-8">
      <div className="max-w-xl mx-auto space-y-6">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4 inline-flex items-center gap-1"
          >
            ← Dashboard
          </button>
          <h1 className="font-display text-3xl font-semibold text-ink">Profile</h1>
        </div>

        {/* ── Avatar + email ───────────────────────────────────────────── */}
        <Card>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-moss flex items-center justify-center flex-shrink-0">
              <span className="font-display text-2xl font-semibold text-paper-card">
                {avatarLetter}
              </span>
            </div>
            <div>
              <p className="font-sans font-medium text-sm text-ink">{user?.email}</p>
              <p className="font-mono text-[10px] text-ink-soft mt-0.5">FarmLens account</p>
            </div>
          </div>
        </Card>

        {/* ── Stats row ────────────────────────────────────────────────── */}
        <Card padding="p-5">
          <div className="grid grid-cols-3 gap-4">
            <StatBox value={fieldCount}                   label="Fields"        />
            <StatBox value={scanCount}                    label="Scans"         />
            <StatBox
              value={totalAcreage > 0 ? `${totalAcreage.toFixed(1)} ac` : '—'}
              label="Total acreage"
            />
          </div>
        </Card>

        {/* ── Notification settings ─────────────────────────────────────── */}
        {settings && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
              Notifications
            </p>
            <div className="space-y-4">
              {([
                { key: 'disease_alerts',       label: 'Disease alerts',       desc: 'Alert when a scan detects disease' },
                { key: 'weather_warnings',      label: 'Weather warnings',     desc: 'Notify on severe weather advisory' },
                { key: 'irrigation_reminders',  label: 'Irrigation reminders', desc: 'Daily irrigation recommendation' },
              ] as const).map(({ key, label, desc }) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-sans text-sm text-ink font-medium">{label}</p>
                    <p className="font-sans text-xs text-ink-soft">{desc}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {savingKey === key && (
                      <span className="font-mono text-[9px] text-ink-soft">saving…</span>
                    )}
                    <Toggle
                      checked={settings[key]}
                      onChange={v => patchSetting(key, v)}
                      label={label}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* ── Preferences ──────────────────────────────────────────────── */}
        {settings && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
              Preferences
            </p>
            <div className="space-y-4">
              {/* Units */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-sans text-sm text-ink font-medium">Units</p>
                  <p className="font-sans text-xs text-ink-soft">Temperature and measurement system</p>
                </div>
                <select
                  value={settings.units}
                  onChange={e => patchSetting('units', e.target.value)}
                  className="font-mono text-xs text-ink bg-paper border border-line rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-moss"
                >
                  <option value="metric">Metric (°C, kg)</option>
                  <option value="imperial">Imperial (°F, lb)</option>
                </select>
              </div>

              <div className="h-px bg-line" />

              {/* Language */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-sans text-sm text-ink font-medium">Language</p>
                  <p className="font-sans text-xs text-ink-soft">Display language preference</p>
                </div>
                <select
                  value={settings.language}
                  onChange={e => patchSetting('language', e.target.value)}
                  className="font-mono text-xs text-ink bg-paper border border-line rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-moss"
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="te">Telugu</option>
                  <option value="ta">Tamil</option>
                  <option value="pa">Punjabi</option>
                </select>
              </div>
            </div>
          </Card>
        )}

        {/* ── Navigation links ─────────────────────────────────────────── */}
        <Card padding="p-0">
          <button
            type="button"
            onClick={() => navigate('/field-setup')}
            className="w-full flex items-center justify-between px-5 py-4 font-sans text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-t-2xl"
          >
            <span>Manage fields</span>
            <span className="text-ink-soft">→</span>
          </button>
          <div className="h-px bg-line mx-5" />
          <button
            type="button"
            onClick={() => navigate('/history')}
            className="w-full flex items-center justify-between px-5 py-4 font-sans text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            <span>Scan history</span>
            <span className="text-ink-soft">→</span>
          </button>
          <div className="h-px bg-line mx-5" />
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="w-full flex items-center justify-between px-5 py-4 font-sans text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-b-2xl"
          >
            <span>Farm map</span>
            <span className="text-ink-soft">→</span>
          </button>
        </Card>

        {/* ── Log out ──────────────────────────────────────────────────── */}
        <button
          type="button"
          onClick={handleLogOut}
          className="w-full border border-rust text-rust font-sans font-semibold text-sm py-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rust"
        >
          Log out
        </button>

        <footer className="text-center pt-2 pb-4">
          <p className="font-mono text-[10px] text-ink-soft">FarmLens AI</p>
        </footer>

      </div>
    </div>
  )
}
