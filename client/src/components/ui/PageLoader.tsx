/**
 * Full-screen centered loading indicator.
 */
export default function PageLoader() {
  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{
        background: 'radial-gradient(circle at 10% 0%, rgba(92, 130, 91, 0.07), transparent 30%), #F3F0E7',
      }}
    >
      <div className="flex flex-col items-center gap-4">
        {/* Animated leaf mark */}
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ background: '#173B2A' }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3c-5 2-8 6-8 11a8 8 0 0016 0c0-5-3-9-8-11z" stroke="#FBFAF5" strokeWidth="1.5"/>
            <path d="M12 7v13" stroke="#FBFAF5" strokeWidth="1.5"/>
          </svg>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
          Loading…
        </p>
      </div>
    </div>
  )
}
