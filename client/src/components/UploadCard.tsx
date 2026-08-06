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
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,.5) 0%, rgba(0,0,0,.05) 25%, rgba(0,0,0,.05) 65%, rgba(0,0,0,.7) 100%)' }} />

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-4">
          <button
            type="button"
            onClick={handleReset}
            aria-label="Retake"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white text-base"
            style={{ background: 'rgba(0,0,0,.45)' }}
          >
            ✕
          </button>
          {fieldLabel && (
            <div
              className="flex items-center gap-1.5 text-white px-3 py-2 rounded-full"
              style={{ background: 'rgba(0,0,0,.45)', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px' }}
            >
              📍 {fieldLabel}
            </div>
          )}
          <div className="w-9 h-9" /> {/* spacer */}
        </div>

        {/* Bottom bar — Analyze button */}
        <div className="absolute bottom-0 left-0 right-0 z-10 flex items-center justify-center gap-4 px-6 pb-7 pt-4">
          <button
            type="button"
            onClick={() => onAnalyze(selectedFile)}
            className="flex-1 font-sans font-semibold text-sm py-3.5 rounded-2xl focus-visible:outline-none"
            style={{ background: '#41573A', color: '#FBF8F0' }}
          >
            🔬 Analyze crop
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
      {/* Dark green camera background */}
      <div
        className="absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.1) 22%, rgba(0,0,0,.1) 65%, rgba(0,0,0,.75) 100%), radial-gradient(ellipse at center, #4A6B36 0%, #2E3E28 55%, #1B241A 100%)',
        }}
      />
      {/* Subtle stripe texture */}
      <div
        className="absolute inset-0"
        style={{
          opacity: 0.5,
          backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,.03) 0 2px, transparent 2px 14px)',
        }}
      />

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-4">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white text-base"
            style={{ background: 'rgba(0,0,0,.4)' }}
          >
            ✕
          </button>
        ) : <div className="w-9 h-9" />}

        {fieldLabel && (
          <div
            className="flex items-center gap-1.5 text-white px-3 py-2 rounded-full"
            style={{ background: 'rgba(0,0,0,.4)', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px' }}
          >
            📍 {fieldLabel} ▾
          </div>
        )}

        {/* Flash placeholder */}
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm"
          style={{ background: 'rgba(0,0,0,.4)' }}
        >
          ⚡
        </div>
      </div>

      {/* Hint text */}
      <div
        className="absolute left-0 right-0 z-10 text-center"
        style={{ top: '100px', color: '#F3EFE3', fontSize: '12.5px', textShadow: '0 2px 8px rgba(0,0,0,.4)' }}
      >
        Fill the frame with a single leaf
      </div>

      {/* Guide-frame corners */}
      <div className="absolute z-10" style={{ top: '130px', left: '38px', right: '38px', bottom: '180px' }}>
        {/* top-left */}
        <div className="absolute top-0 left-0 w-7 h-7" style={{ borderTop: '2.5px solid #F3EFE3', borderLeft: '2.5px solid #F3EFE3', borderRadius: '6px 0 0 0' }} />
        {/* top-right */}
        <div className="absolute top-0 right-0 w-7 h-7" style={{ borderTop: '2.5px solid #F3EFE3', borderRight: '2.5px solid #F3EFE3', borderRadius: '0 6px 0 0' }} />
        {/* bottom-left */}
        <div className="absolute bottom-0 left-0 w-7 h-7" style={{ borderBottom: '2.5px solid #F3EFE3', borderLeft: '2.5px solid #F3EFE3', borderRadius: '0 0 0 6px' }} />
        {/* bottom-right */}
        <div className="absolute bottom-0 right-0 w-7 h-7" style={{ borderBottom: '2.5px solid #F3EFE3', borderRight: '2.5px solid #F3EFE3', borderRadius: '0 0 6px 0' }} />
      </div>

      {/* Bottom bar — shutter + gallery */}
      <div className="absolute bottom-0 left-0 right-0 z-10 flex items-center justify-between px-6 pb-7">
        {/* Last scan thumbnail placeholder */}
        <div className="w-11 h-11 rounded-xl border-2 flex-shrink-0" style={{ background: 'linear-gradient(135deg,#6B7F4B,#42562F)', borderColor: 'rgba(255,255,255,.45)' }} />

        {/* Shutter — triggers camera on mobile, file picker on desktop */}
        <label
          aria-label="Take or upload a photo"
          className="w-[70px] h-[70px] rounded-full flex items-center justify-center cursor-pointer"
          style={{ background: '#fff', border: '4px solid rgba(255,255,255,.4)' }}
        >
          <div className="w-14 h-14 rounded-full" style={{ background: '#F3EFE3' }} />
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

        {/* Gallery picker */}
        <label
          aria-label="Pick from gallery"
          className="w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer text-white text-base flex-shrink-0"
          style={{ background: 'rgba(0,0,0,.4)' }}
        >
          🖼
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

      <style>{`
        @keyframes scanPulse {
          0%, 100% { opacity: 0.6 }
          50%       { opacity: 1 }
        }
      `}</style>
    </div>
  )
}
