import { useEffect, useState } from 'react'

const STEPS = [
  'Detecting crop type',
  'Checking for disease',
  'Comparing to field history',
  'Generating recommendation',
]

interface ScanningLoaderProps {
  /** Blob preview URL of the image being analysed */
  previewUrl?: string | null
}

export default function ScanningLoader({ previewUrl }: ScanningLoaderProps) {
  // Advance through analysis steps every ~900ms
  const [stepIndex, setStepIndex] = useState(0)

  useEffect(() => {
    if (stepIndex >= STEPS.length - 1) return
    const t = setTimeout(() => setStepIndex(s => s + 1), 900)
    return () => clearTimeout(t)
  }, [stepIndex])

  // Progress % is linearly tied to current step (max ~85% — server response resolves the rest)
  const progressPct = Math.round(((stepIndex + 1) / STEPS.length) * 85)

  return (
    <div
      className="relative w-full rounded-[28px] overflow-hidden flex flex-col items-center justify-center px-8"
      style={{ aspectRatio: '9/14', background: 'linear-gradient(180deg, #131C12 0%, #0B120A 100%)' }}
    >
      {/* ── Captured photo thumbnail with animated scan-line ─────────────── */}
      <div
        className="relative mb-8 flex-shrink-0"
        style={{
          width: '200px',
          height: '200px',
          borderRadius: '22px',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(0,0,0,.4)',
          background: 'linear-gradient(135deg,#6B7F4B,#42562F)',
        }}
      >
        {previewUrl && (
          <img
            src={previewUrl}
            alt="Crop being analysed"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {/* Animated scan line */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: '2px',
            background: 'linear-gradient(90deg, transparent, rgba(197,222,181,0.90), transparent)',
            boxShadow: '0 0 10px 2px rgba(197,222,181,0.45)',
            animation: 'scanSlide 1.8s ease-in-out infinite',
          }}
        />
      </div>

      {/* ── Leaf icon — glass treatment ────────────────────────────────────── */}
      <div
        className="flex items-center justify-center mb-4 flex-shrink-0"
        style={{
          width: '52px',
          height: '52px',
          borderRadius: '50%',
          background: 'rgba(197,222,181,0.10)',
          border: '1px solid rgba(197,222,181,0.30)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3c-5 2-8 6-8 11a8 8 0 0016 0c0-5-3-9-8-11z" stroke="rgba(197,222,181,0.85)" strokeWidth="1.6"/>
          <path d="M12 7v13" stroke="rgba(197,222,181,0.85)" strokeWidth="1.6"/>
        </svg>
      </div>

      {/* ── Status text ───────────────────────────────────────────────────── */}
      <p
        className="text-center mb-1.5"
        style={{ fontFamily: "'Fraunces', serif", fontSize: '17px', fontWeight: 600, color: '#F3EFE3' }}
      >
        {STEPS[stepIndex]}…
      </p>
      <p
        className="text-center"
        style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: 'rgba(243,239,227,0.50)', letterSpacing: '0.12em' }}
      >
        STEP {stepIndex + 1} OF {STEPS.length}
      </p>

      {/* ── Progress bar ──────────────────────────────────────────────────── */}
      <div
        className="w-full mt-5 overflow-hidden flex-shrink-0"
        style={{ height: '3px', borderRadius: '3px', background: 'rgba(255,255,255,0.10)' }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            borderRadius: '3px',
            background: 'rgba(197,222,181,0.75)',
            transition: 'width 0.8s ease',
          }}
        />
      </div>

      {/* ── Step list — glass panel ────────────────────────────────────────── */}
      <div
        className="w-full mt-5 flex flex-col gap-2 p-3.5 rounded-2xl flex-shrink-0"
        style={{
          background: 'rgba(255,255,255,0.05)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {STEPS.map((step, i) => {
          const isDone   = i < stepIndex
          const isActive = i === stepIndex
          return (
            <div
              key={step}
              className="flex items-center gap-2.5"
              style={{
                fontSize: '11.5px',
                fontFamily: "'Work Sans', sans-serif",
                color: isDone
                  ? 'rgba(197,222,181,0.90)'
                  : isActive
                  ? '#F3EFE3'
                  : 'rgba(243,239,227,0.32)',
              }}
            >
              {/* Step indicator */}
              <div
                className="flex items-center justify-center flex-shrink-0"
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: '1px solid currentColor',
                  fontSize: '9px',
                }}
              >
                {isDone ? '✓' : isActive ? '◉' : ''}
              </div>
              {step}
            </div>
          )
        })}
      </div>
    </div>
  )
}
