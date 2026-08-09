import type { DragEvent} from 'react';
import { useState, useRef, useEffect } from 'react'

interface UploadCardProps {
  onAnalyze: (file: File) => void
  /** Label shown in the field-selector pill, e.g. "Field A — Tomato" */
  fieldLabel?: string
  onClose?: () => void
}

export default function UploadCard({ onAnalyze, fieldLabel, onClose }: UploadCardProps) {
  const [selectedFile, setSelectedFile]   = useState<File | null>(null)
  const [previewUrl,   setPreviewUrl]     = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  // Revoke blob URL on unmount
  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }
  }, [previewUrl])

  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith('image/')) return
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFileSelect(file)
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }

  const handleReset = () => {
    setSelectedFile(null)
    setPreviewUrl(null)
    if (fileInputRef.current)   fileInputRef.current.value   = ''
    if (cameraInputRef.current) cameraInputRef.current.value = ''
  }

  // ── After image chosen — show preview + confirm ───────────────────────────
  if (previewUrl && selectedFile) {
    return (
      <div className="relative w-full rounded-[28px] overflow-hidden" style={{ aspectRatio: '9/14', background: '#111' }}>
        {/* Preview fills background */}
        <img
          src={previewUrl}
          alt="Crop preview"
          className="absolute inset-0 w-full h-full object-cover"
        />
        {/* Dim overlay */}
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(0,0,0,.52) 0%, rgba(0,0,0,.04) 25%, rgba(0,0,0,.04) 60%, rgba(0,0,0,.75) 100%)' }}
        />

        {/* Top bar — glass controls */}
        <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-4">
          <button
            type="button"
            onClick={handleReset}
            aria-label="Retake"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            style={{
              background: 'rgba(255,255,255,0.18)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.25)',
            }}
          >
            ✕
          </button>
          {fieldLabel && (
            <div
              className="flex items-center gap-1.5 text-white px-3 py-1.5 rounded-full"
              style={{
                background: 'rgba(255,255,255,0.18)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.25)',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10.5px',
              }}
            >
              📍 {fieldLabel}
            </div>
          )}
          <div className="w-9 h-9" /> {/* spacer */}
        </div>

        {/* Bottom bar — glass analyze button */}
        <div className="absolute bottom-0 left-0 right-0 z-10 px-5 pb-7 pt-4">
          <button
            type="button"
            onClick={() => onAnalyze(selectedFile)}
            className="w-full font-sans font-semibold text-sm py-3.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 transition-all duration-200"
            style={{
              background: 'rgba(23,59,42,0.85)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid rgba(255,255,255,0.20)',
              color: '#FBFAF5',
            }}
          >
            Analyze crop →
          </button>
        </div>
      </div>
    )
  }

  // ── Default state — camera viewfinder UI ─────────────────────────────────
  return (
    <div
      className="relative w-full rounded-[28px] overflow-hidden"
      style={{ aspectRatio: '9/14' }}
      onDragOver={e => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Dark agricultural background */}
      <div
        className="absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, rgba(0,0,0,.52) 0%, rgba(0,0,0,.08) 22%, rgba(0,0,0,.08) 65%, rgba(0,0,0,.80) 100%), radial-gradient(ellipse at center, #3D5C2E 0%, #1F3019 55%, #141E13 100%)',
        }}
      />
      {/* Subtle texture */}
      <div
        className="absolute inset-0"
        style={{
          opacity: 0.4,
          backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,.025) 0 2px, transparent 2px 14px)',
        }}
      />

      {/* Top bar — glass controls */}
      <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-4">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            style={{
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.22)',
            }}
          >
            ✕
          </button>
        ) : <div className="w-9 h-9" />}

        {fieldLabel && (
          <div
            className="flex items-center gap-1.5 text-white px-3 py-1.5 rounded-full"
            style={{
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.22)',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '10.5px',
            }}
          >
            📍 {fieldLabel} ▾
          </div>
        )}

        {/* Gallery picker — top right */}
        <label
          aria-label="Pick from gallery"
          className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer text-white text-sm flex-shrink-0 focus-visible:outline-none"
          style={{
            background: 'rgba(255,255,255,0.16)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: '1px solid rgba(255,255,255,0.22)',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.6" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="3"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleInputChange}
            className="hidden"
            aria-label="Select from gallery"
          />
        </label>
      </div>

      {/* Hint text */}
      <div
        className="absolute left-0 right-0 z-10 text-center"
        style={{
          top: '100px',
          color: 'rgba(243,239,227,0.85)',
          fontSize: '12px',
          fontFamily: "'Work Sans', sans-serif",
          letterSpacing: '0.02em',
        }}
      >
        Fill the frame with a single leaf
      </div>

      {/* Guide-frame corners — refined */}
      <div className="absolute z-10" style={{ top: '130px', left: '40px', right: '40px', bottom: '175px' }}>
        <div className="absolute top-0 left-0 w-7 h-7" style={{ borderTop: '2px solid rgba(243,239,227,0.80)', borderLeft: '2px solid rgba(243,239,227,0.80)', borderRadius: '6px 0 0 0' }} />
        <div className="absolute top-0 right-0 w-7 h-7" style={{ borderTop: '2px solid rgba(243,239,227,0.80)', borderRight: '2px solid rgba(243,239,227,0.80)', borderRadius: '0 6px 0 0' }} />
        <div className="absolute bottom-0 left-0 w-7 h-7" style={{ borderBottom: '2px solid rgba(243,239,227,0.80)', borderLeft: '2px solid rgba(243,239,227,0.80)', borderRadius: '0 0 0 6px' }} />
        <div className="absolute bottom-0 right-0 w-7 h-7" style={{ borderBottom: '2px solid rgba(243,239,227,0.80)', borderRight: '2px solid rgba(243,239,227,0.80)', borderRadius: '0 0 6px 0' }} />
      </div>

      {/* Bottom bar — shutter */}
      <div className="absolute bottom-0 left-0 right-0 z-10 flex items-center justify-center px-6 pb-8">
        {/* Shutter — camera capture on mobile */}
        <label
          aria-label="Take or upload a photo"
          className="w-[72px] h-[72px] rounded-full flex items-center justify-center cursor-pointer focus-within:ring-2 focus-within:ring-white/60"
          style={{ background: 'rgba(255,255,255,0.90)', border: '4px solid rgba(255,255,255,0.35)' }}
        >
          <div className="w-[58px] h-[58px] rounded-full" style={{ background: '#F3EFE3' }} />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleInputChange}
            className="hidden"
            aria-label="Capture photo"
          />
        </label>
      </div>
    </div>
  )
}
