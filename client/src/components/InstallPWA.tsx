import { useState, useEffect } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

export default function InstallPWA() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  // Read display-mode synchronously at init so we never call setState inside an effect body
  const [isInstalled, setIsInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches
  )

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const { outcome } = await installPrompt.userChoice
    if (outcome === 'accepted') {
      setIsInstalled(true)
      setInstallPrompt(null)
    }
  }

  if (isInstalled || !installPrompt) return null

  return (
    // Floats above BottomNav — bottom-20 clears the 56 px nav bar + safe-area
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-paper-card border border-line rounded-2xl px-5 py-3.5 shadow-lg whitespace-nowrap">
      <span className="text-xl" aria-hidden="true">🌿</span>
      <div>
        <p className="font-sans font-semibold text-sm text-ink leading-tight">Install FarmLens AI</p>
        <p className="font-mono text-[10px] text-ink-soft mt-0.5">Add to home screen for quick access</p>
      </div>
      <button
        type="button"
        onClick={handleInstall}
        className="bg-moss text-paper-card font-sans font-semibold text-xs px-4 py-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss-deep"
      >
        Install
      </button>
      <button
        type="button"
        onClick={() => setInstallPrompt(null)}
        aria-label="Dismiss install prompt"
        className="font-mono text-ink-soft text-base leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss rounded"
      >
        ✕
      </button>
    </div>
  )
}
