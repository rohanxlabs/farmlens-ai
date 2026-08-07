import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Field } from '../hooks/useScanAnalysis'
import { authFetch } from '../lib/api'

// ── Crop options with emoji ────────────────────────────────────────────────────
const CROP_OPTIONS: { label: string; emoji: string }[] = [
  { label: 'Tomato',  emoji: '🍅' },
  { label: 'Wheat',   emoji: '🌾' },
  { label: 'Cotton',  emoji: '🌱' },
  { label: 'Rice',    emoji: '🌾' },
  { label: 'Maize',   emoji: '🌽' },
  { label: 'Other',   emoji: '➕' },   // selecting this reveals a free-text input
]

// ── Step indicator (3 dots, first 2 filled = account created, now setting up fields)
const STEPS = [true, true, false]

export default function FieldSetup() {
  const navigate = useNavigate()

  const [fields,        setFields]        = useState<Field[]>([])
  const [loadingFields, setLoadingFields] = useState(true)
  const [name,          setName]          = useState('')
  const [crop,          setCrop]          = useState('')
  const [customCrop,    setCustomCrop]    = useState('')
  const [acreage,       setAcreage]       = useState('')
  const [submitting,    setSubmitting]    = useState(false)
  const [formError,     setFormError]     = useState<string | null>(null)
  const [deletingId,    setDeletingId]    = useState<string | null>(null)

  const fetchFields = async () => {
    try {
      const res = await authFetch('/api/fields')
      if (res.ok) {
        const data: Field[] = await res.json()
        setFields(data)
      }
    } finally {
      setLoadingFields(false)
    }
  }

  useEffect(() => { fetchFields() }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const resolvedCrop = crop === 'Other' ? customCrop.trim() : crop
    if (!name.trim())     { setFormError('Field name is required.'); return }
    if (!crop)            { setFormError('Please select a crop.'); return }
    if (crop === 'Other' && !customCrop.trim()) { setFormError('Please enter your crop name.'); return }
    setSubmitting(true)
    try {
      const res = await authFetch('/api/fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          crop: resolvedCrop,
          acreage: acreage ? parseFloat(acreage) : null,
        }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to create field')
      }
      await fetchFields()
      setName('')
      setCrop('')
      setCustomCrop('')
      setAcreage('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (fieldId: string) => {
    setDeletingId(fieldId)
    try {
      const res = await authFetch(`/api/fields/${fieldId}`, { method: 'DELETE' })
      if (res.ok) {
        setFields(prev => prev.filter(f => f.id !== fieldId))
      }
    } catch (err) {
      console.error('Failed to delete field', err)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-paper flex flex-col pb-24">

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="px-6 pt-6 pb-2">
        {/* Step progress dots */}
        <div className="flex gap-1.5 mb-5">
          {STEPS.map((done, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${done ? 'bg-moss' : 'bg-line'}`}
            />
          ))}
        </div>
        <h1 className="font-display text-[22px] font-semibold text-ink mb-1">Set up your fields</h1>
        <p className="font-sans text-[12px] text-ink-soft">
          Add each field so we can track its health separately
        </p>
      </div>

      {/* ── Scrollable content ────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-6 pb-4">

        {/* Field name */}
        <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mt-5 mb-1.5">
          Field name
        </p>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. North Block"
          className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
        />

        {/* Crop type grid */}
        <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mt-4 mb-2">
          Crop type
        </p>
        <div className="grid grid-cols-3 gap-2">
          {CROP_OPTIONS.map(({ label, emoji }) => (
            <button
              key={label}
              type="button"
              onClick={() => { setCrop(label); if (label !== 'Other') setCustomCrop('') }}
              className={`flex flex-col items-center py-3 px-2 rounded-xl border-[1.5px] text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss ${
                crop === label
                  ? 'border-moss bg-moss-soft text-moss-deep'
                  : 'border-line bg-paper-card text-ink'
              }`}
            >
              <span className="text-lg mb-1">{emoji}</span>
              {label}
            </button>
          ))}
        </div>

        {/* Free-text input revealed when "Other" is selected */}
        {crop === 'Other' && (
          <input
            type="text"
            autoFocus
            value={customCrop}
            onChange={e => setCustomCrop(e.target.value)}
            placeholder="e.g. Soybean, Sugarcane…"
            maxLength={50}
            className="w-full mt-2 bg-paper-card border border-moss rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
          />
        )}

        {/* Acreage */}
        <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mt-4 mb-1.5">
          Acreage <span className="normal-case">(optional)</span>
        </p>
        <input
          type="number"
          min="0"
          step="0.1"
          value={acreage}
          onChange={e => setAcreage(e.target.value)}
          placeholder="e.g. 2.4"
          className="w-full bg-paper-card border border-line rounded-xl px-4 py-3 font-sans text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
        />

        {/* Error */}
        {formError && (
          <p className="font-sans text-sm text-rust mt-2">{formError}</p>
        )}

        {/* Add button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="w-full mt-4 border-[1.5px] border-dashed border-moss rounded-xl py-3 text-center font-sans text-[12px] font-semibold text-moss disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
        >
          {submitting ? 'Adding…' : '+ Add another field'}
        </button>

        {/* Already added list */}
        {loadingFields ? (
          <p className="font-mono text-[11px] text-ink-soft mt-6">Loading…</p>
        ) : fields.length > 0 && (
          <>
            <p className="font-mono text-[9.5px] uppercase tracking-widest text-ink-soft mt-5 mb-2">
              Already added
            </p>
            <div className="space-y-2">
              {fields.map(f => (
                <div
                  key={f.id}
                  className="flex items-center gap-2.5 bg-paper-card border border-line rounded-xl px-3.5 py-2.5"
                >
                  <span className="w-2 h-2 rounded-full bg-moss flex-shrink-0" />
                  <span className="font-sans font-semibold text-[12.5px] text-ink flex-1">{f.name}</span>
                  <span className="font-sans text-[11px] text-ink-soft">
                    {f.crop}
                    {f.acreage != null ? ` · ${f.acreage} ac` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(f.id)}
                    disabled={deletingId === f.id}
                    aria-label={`Delete ${f.name}`}
                    className="ml-1 w-6 h-6 rounded-full flex items-center justify-center text-ink-soft hover:text-rust hover:bg-rust-soft transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rust flex-shrink-0"
                  >
                    {deletingId === f.id ? '…' : '✕'}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

      </div>

      {/* ── Sticky footer ─────────────────────────────────────────────────── */}
      <div className="sticky bottom-0 left-0 right-0 bg-paper border-t border-line px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="w-full bg-moss text-paper-card font-sans font-semibold text-[13.5px] py-3.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
        >
          Continue
        </button>
      </div>

    </div>
  )
}
