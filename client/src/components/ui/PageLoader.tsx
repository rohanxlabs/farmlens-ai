/**
 * Full-screen centered loading indicator.
 * Replaces the repeated inline loading divs across all authenticated pages.
 */
export default function PageLoader() {
  return (
    <div className="min-h-screen bg-paper flex items-center justify-center">
      <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">
        Loading…
      </p>
    </div>
  )
}
