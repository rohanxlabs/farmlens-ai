import { useLocation, useNavigate } from 'react-router-dom'

interface NavItem {
  label: string
  icon: string
  href: string
  /**
   * Additional paths that should also illuminate this tab's active state.
   * For the Scan tab this is intentionally absent — Scan is a transient action,
   * not a destination, so it never owns an active state.
   */
  activePaths?: string[]
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Home',    icon: '🏠', href: '/dashboard', activePaths: ['/field-setup', '/fields'] },
  { label: 'Map',     icon: '🗺',  href: '/map' },
  { label: 'Scan',    icon: '📸', href: '' },   // action-only — no active destination
  { label: 'Chat',    icon: '🤖', href: '/chat' },
  { label: 'Profile', icon: '👤', href: '/profile' },
]

/** Authenticated-only persistent bottom navigation bar. */
export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()

  const isActive = (item: NavItem): boolean => {
    if (!item.href) return false          // Scan is never "active"
    if (location.pathname === item.href) return true
    if (item.activePaths) {
      return item.activePaths.some(p => p && location.pathname.startsWith(p))
    }
    return false
  }

  const handleNav = (item: NavItem) => {
    if (item.label === 'Scan') {
      // Scan is a transient action — open the capture modal on dashboard
      navigate('/dashboard', { state: { openScan: true } })
    } else {
      navigate(item.href)
    }
  }

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 bg-paper-card border-t border-line"
      aria-label="Main navigation"
    >
      {/* Safe-area inset for iOS home-indicator */}
      <div className="flex items-stretch max-w-2xl mx-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {NAV_ITEMS.map((item) => {
          const active = isActive(item)
          const isScan = item.label === 'Scan'
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNav(item)}
              aria-label={item.label}
              aria-current={active && !isScan ? 'page' : undefined}
              className={`
                relative flex-1 flex flex-col items-center justify-center gap-1 pt-3 pb-3 min-h-[56px]
                transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-moss
                ${isScan ? 'text-ink' : active ? 'text-moss' : 'text-ink-soft'}
              `}
            >
              {isScan ? (
                /* Scan CTA button — prominent green circle */
                <span className="w-10 h-10 -mt-5 rounded-full bg-moss flex items-center justify-center text-lg shadow-md" aria-hidden="true">
                  📸
                </span>
              ) : (
                <span className="text-xl leading-none" aria-hidden="true">{item.icon}</span>
              )}
              <span
                className={`font-mono text-[10px] uppercase tracking-wide leading-none transition-colors ${
                  active && !isScan ? 'text-moss font-semibold' : 'text-ink-soft'
                }`}
              >
                {item.label}
              </span>
              {/* Active dot indicator */}
              {active && !isScan && (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-moss" aria-hidden="true" />
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
