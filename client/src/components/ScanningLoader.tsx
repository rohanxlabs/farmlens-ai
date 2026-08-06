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
      style={{ aspectRatio: '9/14', background: 'linear-gradient(180deg,#1B241A,#111)' }}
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
            height: '3px',
            background: 'linear-gradient(90deg, transparent, #C9E6A8, transparent)',
            boxShadow: '0 0 12px 2px rgba(201,230,168,.6)',
            animation: 'scanSlide 1.6s ease-in-out infinite',
          }}
        />
      </div>

      {/* ── Leaf icon ─────────────────────────────────────────────────────── */}
      <div
        className="flex items-center justify-center mb-4 flex-shrink-0"
        style={{
          width: '52px',
          height: '52px',
          borderRadius: '50%',
          background: 'rgba(201,230,168,.15)',
          border: '1.5px solid rgba(201,230,168,.4)',
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3c-5 2-8 6-8 11a8 8 0 0016 0c0-5-3-9-8-11z" stroke="#C9E6A8" strokeWidth="1.6"/>
          <path d="M12 7v13" stroke="#C9E6A8" strokeWidth="1.6"/>
        </svg>
      </div>

      {/* ── Status text ───────────────────────────────────────────────────── */}
      <p
        className="text-center mb-2"
        style={{ fontFamily: "'Fraunces', serif", fontSize: '18px', fontWeight: 600, color: '#F3EFE3' }}
      >
        {STEPS[stepIndex]}…
      </p>
      <p
        className="text-center"
        style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: 'rgba(243,239,227,.6)' }}
      >
        STEP {stepIndex + 1} OF {STEPS.length}
      </p>

      {/* ── Progress bar ──────────────────────────────────────────────────── */}
      <div
        className="w-full mt-6 overflow-hidden flex-shrink-0"
        style={{ height: '4px', borderRadius: '3px', background: 'rgba(255,255,255,.15)' }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            borderRadius: '3px',
            background: '#C9E6A8',
            transition: 'width 0.7s ease',
          }}
        />
      </div>

      {/* ── Step list ─────────────────────────────────────────────────────── */}
      <div className="w-full mt-6 flex flex-col gap-2.5">
        {STEPS.map((step, i) => {
          const isDone   = i < stepIndex
          const isActive = i === stepIndex
          return (
            <div
              key={step}
              className="flex items-center gap-2.5"
              style={{
                fontSize: '12px',
                color: isDone
                  ? '#C9E6A8'
                  : isActive
                  ? '#F3EFE3'
                  : 'rgba(243,239,227,.4)',
              }}
            >
              {/* Step dot */}
              <div
                className="flex items-center justify-center flex-shrink-0"
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: '1.5px solid currentColor',
                  fontSize: '9px',
                }}
              >
                {isDone ? '✓' : isActive ? '●' : ''}
              </div>
              {step}
            </div>
          )
        })}
      </div>

      {/* Keyframes */}
      <style>{`
        @keyframes scanSlide {
          0%   { top: 10% }
          50%  { top: 80% }
          100% { top: 10% }
        }
      `}</style>
    </div>
  )
}
