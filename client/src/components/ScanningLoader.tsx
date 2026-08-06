import { useEffect, useState } from 'react'

export default function ScanningLoader() {
  const [dots, setDots] = useState('')

  useEffect(() => {
    const interval = setInterval(() => {
      setDots(prev => (prev.length >= 3 ? '' : prev + '.'))
    }, 400)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="w-full bg-paper-card border border-line rounded-2xl p-8 text-center space-y-5 mt-2">

      {/* Spinner */}
      <div className="flex items-center justify-center">
        <div className="relative w-16 h-16">
          {/* Track ring */}
          <div className="absolute inset-0 rounded-full border-2 border-line" />
          {/* Spinning arc */}
          <div
            className="absolute inset-0 rounded-full border-2 border-transparent border-t-moss"
            style={{ animation: 'spin 1s linear infinite' }}
          />
          {/* Leaf icon centered */}
          <div className="absolute inset-0 flex items-center justify-center">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#41573A"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
            </svg>
          </div>
        </div>
      </div>

      {/* Scan line */}
      <div className="w-40 h-0.5 bg-line rounded-full mx-auto overflow-hidden">
        <div
          className="w-2/5 h-full bg-gradient-to-r from-transparent via-moss to-transparent"
          style={{ animation: 'scanLine 1.5s ease-in-out infinite' }}
        />
      </div>

      {/* Text */}
      <div>
        <p className="font-sans font-semibold text-sm text-ink mb-1">
          Analyzing your crop…
        </p>
        <p className="font-mono text-[11px] text-ink-soft uppercase tracking-widest">
          AI is identifying diseases{dots}
        </p>
      </div>

      {/* Status pills */}
      <div className="flex justify-center gap-2">
        <span
          className="font-mono text-[10px] uppercase tracking-wide px-3 py-1 rounded-full bg-moss-soft text-moss-deep border border-line"
          style={{ animation: 'pulse 1.5s ease infinite alternate' }}
        >
          Scanning
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wide px-3 py-1 rounded-full bg-paper border border-line text-ink-soft">
          Analyzing
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wide px-3 py-1 rounded-full bg-paper border border-line text-ink-soft">
          Preparing
        </span>
      </div>

      {/* Keyframes injected once — scoped to this component */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg) }
          to   { transform: rotate(360deg) }
        }
        @keyframes scanLine {
          0%   { transform: translateX(-100%) }
          100% { transform: translateX(350%) }
        }
        @keyframes pulse {
          0%   { opacity: 1 }
          100% { opacity: 0.4 }
        }
      `}</style>
    </div>
  )
}
