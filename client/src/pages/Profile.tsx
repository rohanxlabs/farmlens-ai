import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { PageLoader } from '../components/ui'
import { authFetch } from '../lib/api'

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

// ── Toggle component (inline — matches mock pill style) ───────────────────────
function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex flex-shrink-0 h-[19px] w-[34px] rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${checked ? 'bg-moss' : 'bg-line'}`}
    >
      <span className={`inline-block h-[15px] w-[15px] rounded-full bg-paper-card shadow transition-transform duration-200 ${checked ? 'translate-x-[15px]' : 'translate-x-0'}`} />
    </button>
  )
}

// ── SettingRow ─────────────────────────────────────────────────────────────────
function SettingRow({
  icon, label, value, toggle, onToggle, onTap,
  position = 'middle',
}: {
  icon: string
  label: string
  value?: string
  toggle?: boolean
  onToggle?: (v: boolean) => void
  onTap?: () => void
  position?: 'top' | 'middle' | 'bottom' | 'only'
}) {
  const radius =
    position === 'top'    ? 'rounded-t-2xl rounded-b-none' :
    position === 'bottom' ? 'rounded-b-2xl rounded-t-none' :
    position === 'only'   ? 'rounded-2xl' :
                            'rounded-none'

  const borderTop = position === 'top' || position === 'only' ? '' : 'border-t border-line'

  const inner = (
    <div className={`flex items-center gap-3 bg-paper-card px-3.5 py-3 ${radius} ${borderTop}`}>
      <span className="text-sm w-5 flex-shrink-0">{icon}</span>
      <span className="flex-1 font-sans text-[12.5px] font-medium text-ink">{label}</span>
      {toggle !== undefined && onToggle ? (
        <ToggleSwitch checked={toggle} onChange={onToggle} label={label} />
      ) : (
        <span className="font-sans text-[11px] text-ink-soft">{value}</span>
      )}
    </div>
  )

  if (onTap) {
    return (
      <button type="button" onClick={onTap} className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss">
        {inner}
      </button>
    )
  }
  return inner
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function Profile() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  const [settings,    setSettings]    = useState<UserSettings | null>(null)
  const [fields,      setFields]      = useState<Field[]>([])
  const [scans,       setScans]       = useState<ScanRow[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [savingKey,   setSavingKey]   = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      authFetch('/api/settings').then(r => r.ok ? r.json() : null),
      authFetch('/api/fields').then(r => r.ok ? r.json() : []),
      authFetch('/api/scans?limit=200').then(r => r.ok ? r.json() : []),
    ])
      .then(([s, f, sc]) => {
        setSettings(s)
        setFields(Array.isArray(f) ? f : [])
        setScans(Array.isArray(sc) ? sc : [])
      })
      .catch(console.error)
      .finally(() => setDataLoading(false))
  }, [])

  // Persist a setting change immediately on toggle
  const patchSetting = async (key: keyof Omit<UserSettings, 'user_id'>, value: unknown) => {
    if (!settings) return
    setSettings(prev => prev ? { ...prev, [key]: value } : prev)
    setSavingKey(key)
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      })
      if (res.ok) setSettings(await res.json())
    } catch (e) {
      console.error('Failed to save setting', e)
    } finally {
      setSavingKey(null)
    }
  }

  const handleLogOut = () => { signOut(); navigate('/') }

  // ── Derived ──────────────────────────────────────────────────────────────
  const fieldCount   = fields.length
  const scanCount    = scans.length
  const totalAcreage = fields.reduce((s, f) => s + Number(f.acreage ?? 0), 0)
  const avatarLetter = (user?.email ?? 'F')[0].toUpperCase()
  const displayName  = user?.email?.split('@')[0] ?? 'Farmer'

  // "Member since {Month} {Year}" from real user.created_at
  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null

  if (dataLoading) return <PageLoader />

  return (
    <div
      className="min-h-screen pb-28"
      style={{
        background: 'radial-gradient(circle at 10% 0%, rgba(92, 130, 91, 0.07), transparent 30%), #F3F0E7',
      }}
    >

      {/* ── Profile header — glass treatment ─────────────────────────────── */}
      <div
        className="px-6 pt-12 pb-6 text-center relative overflow-hidden"
        style={{
          background: 'linear-gradient(180deg, rgba(220,232,216,0.70) 0%, rgba(243,240,231,0.40) 100%)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderBottom: '1px solid rgba(23,59,42,0.08)',
        }}
      >
        {/* Avatar */}
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3"
          style={{
            background: '#173B2A',
            border: '3px solid rgba(255,255,255,0.80)',
            boxShadow: '0 8px 24px rgba(23,59,42,0.25)',
          }}
        >
          <span className="font-display text-[24px] font-semibold" style={{ color: '#FBFAF5' }}>{avatarLetter}</span>
        </div>

        <h1 className="font-display text-[19px] font-semibold text-ink capitalize">{displayName}</h1>
        {memberSince && (
          <p className="font-sans text-[11.5px] text-ink-soft mt-0.5">Member since {memberSince}</p>
        )}
      </div>

      {/* ── Stats row ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-2 px-5 mb-5 mt-4">
        {[
          { v: fieldCount,                                                        l: 'Fields'     },
          { v: scanCount,                                                         l: 'Scans'      },
          { v: totalAcreage > 0 ? `${totalAcreage.toFixed(1)} ac` : '—',         l: 'Total area' },
        ].map(({ v, l }) => (
          <div key={l} className="card py-3 px-2 text-center">
            <div className="font-display text-[17px] font-semibold text-ink">{v}</div>
            <div className="font-mono text-[8px] uppercase text-ink-soft mt-0.5 tracking-wide">{l}</div>
          </div>
        ))}
      </div>

      {/* ── Fields group ──────────────────────────────────────────────────── */}
      <div className="px-5 mb-4">
        <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mb-2">Fields</p>
        <SettingRow
          icon="🌾"
          label="Manage fields"
          value={`${fieldCount} field${fieldCount !== 1 ? 's' : ''} ›`}
          onTap={() => navigate('/field-setup')}
          position="only"
        />
      </div>

      {/* ── Notifications group ───────────────────────────────────────────── */}
      {settings && (
        <div className="px-5 mb-4">
          <div className="flex items-center gap-2 mb-2">
            <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft">Notifications</p>
            {/* Toggles are persisted but delivery (push/email/SMS) is not yet implemented */}
            <span className="font-mono text-[8px] uppercase tracking-widest bg-gold-soft text-yellow-800 px-2 py-0.5 rounded-full">
              Coming soon
            </span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line">
            {([
              { key: 'disease_alerts',      icon: '⚠️', label: 'Disease alerts'      },
              { key: 'weather_warnings',     icon: '🌦', label: 'Weather warnings'    },
              { key: 'irrigation_reminders', icon: '💧', label: 'Irrigation reminders' },
            ] as const).map(({ key, icon, label }, i, arr) => (
              <div key={key} className={i > 0 ? 'border-t border-line' : ''}>
                <SettingRow
                  icon={icon}
                  label={label}
                  toggle={settings[key]}
                  onToggle={v => patchSetting(key, v)}
                  position={i === 0 ? 'top' : i === arr.length - 1 ? 'bottom' : 'middle'}
                />
                {savingKey === key && (
                  <p className="font-mono text-[9px] text-ink-soft text-right px-3.5 -mt-1 pb-1">saving…</p>
                )}
              </div>
            ))}
          </div>
          <p className="font-sans text-[10.5px] text-ink-soft mt-1.5 px-1">
            Preferences are saved. Delivery via push / email is not yet active.
          </p>
        </div>
      )}

      {/* ── Preferences group ─────────────────────────────────────────────── */}
      {settings && (
        <div className="px-5 mb-4">
          <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mb-2">Preferences</p>
          <div className="overflow-hidden rounded-2xl border border-line">
            {/* Units */}
            <div className="flex items-center gap-3 bg-paper-card px-3.5 py-3 rounded-t-2xl">
              <span className="text-sm w-5 flex-shrink-0">📏</span>
              <span className="flex-1 font-sans text-[12.5px] font-medium text-ink">Units</span>
              <select
                value={settings.units}
                onChange={e => patchSetting('units', e.target.value)}
                className="font-sans text-[11px] text-ink-soft bg-transparent border-none focus:outline-none cursor-pointer"
              >
                <option value="metric">Metric ›</option>
                <option value="imperial">Imperial ›</option>
              </select>
            </div>
            {/* Language — preference saved, but UI is English-only until i18n is wired up */}
            <div className="flex items-center gap-3 bg-paper-card px-3.5 py-3 border-t border-line rounded-b-2xl">
              <span className="text-sm w-5 flex-shrink-0">🌐</span>
              <span className="flex-1 font-sans text-[12.5px] font-medium text-ink">Language</span>
              <div className="flex items-center gap-1.5">
                <select
                  value={settings.language}
                  onChange={e => patchSetting('language', e.target.value)}
                  className="font-sans text-[11px] text-ink-soft bg-transparent border-none focus:outline-none cursor-pointer"
                >
                  <option value="en">English ›</option>
                  <option value="hi">Hindi ›</option>
                  <option value="te">Telugu ›</option>
                  <option value="ta">Tamil ›</option>
                  <option value="pa">Punjabi ›</option>
                </select>
                {/* UI is English-only until i18n library is integrated */}
                <span className="font-mono text-[8px] uppercase tracking-widest bg-gold-soft text-yellow-800 px-1.5 py-0.5 rounded-full whitespace-nowrap">
                  EN only
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Account group ─────────────────────────────────────────────────── */}
      <div className="px-5 mb-4">
        <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mb-2">Account</p>
        <div className="overflow-hidden rounded-2xl border border-line">
          <SettingRow
            icon="✉️"
            label="Email"
            value={user?.email ?? '—'}
            position="top"
          />
          <SettingRow
            icon="🌾"
            label="Manage fields"
            value={`${fieldCount} field${fieldCount !== 1 ? 's' : ''} ›`}
            onTap={() => navigate('/field-setup')}
            position="bottom"
          />
        </div>
      </div>

      {/* ── Log out ───────────────────────────────────────────────────────── */}
      <div className="px-5 mt-2 mb-4">
        <button
          type="button"
          onClick={handleLogOut}
          className="w-full text-center font-sans text-[12px] font-semibold py-3.5 focus-visible:outline-none rounded-xl transition-colors duration-200"
          style={{ color: '#A94D3F' }}
        >
          Log out
        </button>
      </div>

    </div>
  )
}
