import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, Chip } from '../components/ui'
import type { Field } from '../hooks/useScanAnalysis'

const CROP_OPTIONS = ['Tomato', 'Wheat', 'Cotton', 'Rice', 'Maize', 'Other'] as const

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export default function FieldSetup() {
  const navigate = useNavigate()

  const [fields, setFields] = useState<Field[]>([])
  const [loadingFields, setLoadingFields] = useState(true)

  // Form state
  const [name, setName] = useState('')
  const [crop, setCrop] = useState<string>('')
  const [acreage, setAcreage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const fetchFields = async () => {
    try {
      const res = await fetch('/api/fields', { headers: authHeaders() })
      if (res.ok) {
        const data: Field[] = await res.json()
        setFields(data)
      }
    } finally {
      setLoadingFields(false)
    }
  }

  useEffect(() => {
    fetchFields()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (!name.trim()) {
      setFormError('Field name is required.')
      return
    }
    if (!crop) {
      setFormError('Please select a crop.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/fields', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          name: name.trim(),
          crop,
          acreage: acreage ? parseFloat(acreage) : null,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to create field')
      }

      // Refresh list and clear form
      await fetchFields()
      setName('')
      setCrop('')
      setAcreage('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-paper px-5 py-10">
      <div className="max-w-xl mx-auto space-y-8">

        {/* ── Header ────────────────────────────────────────────────────── */}
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
            Step 1 of 2
          </p>
          <h1 className="font-display text-4xl font-semibold text-ink leading-tight">
            Set up your fields
          </h1>
          <p className="font-sans text-sm text-ink-soft mt-2">
            Add the fields you manage so FarmLens can tag scans and track health over time.
          </p>
        </div>

        {/* ── Existing fields list ──────────────────────────────────────── */}
        {loadingFields ? (
          <p className="font-mono text-[11px] text-ink-soft">Loading fields…</p>
        ) : fields.length > 0 ? (
          <section>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
              Already added
            </p>
            <div className="space-y-2">
              {fields.map((f) => (
                <Card key={f.id} padding="p-3">
                  <div className="flex items-center gap-3">
                    <span className="w-2 h-2 rounded-full bg-moss flex-shrink-0" />
                    <span className="font-sans font-medium text-sm text-ink flex-1">{f.name}</span>
                    <Chip>{f.crop}</Chip>
                    {f.acreage != null && (
                      <span className="font-mono text-[11px] text-ink-soft">{f.acreage} ac</span>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        {/* ── Add field form ────────────────────────────────────────────── */}
        <Card>
          <h2 className="font-display text-xl font-semibold text-ink mb-5">
            Add a field
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Name */}
            <div>
              <label htmlFor="field-name" className="block font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1.5">
                Field name
              </label>
              <input
                id="field-name"
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. North Block"
                className="w-full bg-paper border border-line rounded-xl px-4 py-2.5 font-sans text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
              />
            </div>

            {/* Crop selector */}
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
                Crop
              </p>
              <div className="flex flex-wrap gap-2">
                {CROP_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCrop(c)}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded-full"
                  >
                    <Chip active={crop === c}>{c}</Chip>
                  </button>
                ))}
              </div>
            </div>

            {/* Acreage */}
            <div>
              <label htmlFor="field-acreage" className="block font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-1.5">
                Acreage <span className="normal-case">(optional)</span>
              </label>
              <input
                id="field-acreage"
                type="number"
                min="0"
                step="0.1"
                value={acreage}
                onChange={e => setAcreage(e.target.value)}
                placeholder="e.g. 12.5"
                className="w-full bg-paper border border-line rounded-xl px-4 py-2.5 font-sans text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-moss"
              />
            </div>

            {/* Error */}
            {formError && (
              <p className="font-sans text-sm text-rust">{formError}</p>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-moss text-paper-card font-sans font-semibold text-sm py-3 rounded-xl disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
            >
              {submitting ? 'Adding…' : '+ Add Field'}
            </button>
          </form>
        </Card>

        {/* ── Continue button ───────────────────────────────────────────── */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="font-sans font-semibold text-sm text-moss border border-moss rounded-xl px-6 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss"
          >
            Continue to Dashboard →
          </button>
        </div>

      </div>
    </div>
  )
}
