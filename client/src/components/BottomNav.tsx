import { useLocation, useNavigate } from 'react-router-dom'

interface NavItem {
  label: string
  icon: string
  href: string
  /**
   * Additional paths that should also illuminate this tab's active state.
   * E.g. /fields/:id should keep the Dashboard tab active.
   */
  activePaths?: string[]
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Home',     icon: '🏠', href: '/dashboard',  activePaths: ['/field-setup', '/fields'] },
  { label: 'Map',      icon: '🗺',  href: '/map' },
  { label: 'Insights', icon: '💡', href: '/insights' },
  { label: 'History',  icon: '📋', href: '/history' },
  { label: 'Profile',  icon: '👤', href: '/profile' },
]

/** Authenticated-only persistent bottom navigation bar. */
export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()

  const isActive = (item: NavItem): boolean => {
    if (location.pathname === item.href) return true
    if (item.activePaths) {
      return item.activePaths.some(p => location.pathname.startsWith(p))
    }
    return false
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
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => navigate(item.href)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`
                relative flex-1 flex flex-col items-center justify-center gap-1 pt-3 pb-3 min-h-[56px]
                transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-moss
                ${active ? 'text-moss' : 'text-ink-soft'}
              `}
            >
              <span className="text-xl leading-none" aria-hidden="true">{item.icon}</span>
              <span
                className={`font-mono text-[10px] uppercase tracking-wide leading-none transition-colors ${
                  active ? 'text-moss font-semibold' : 'text-ink-soft'
                }`}
              >
                {item.label}
              </span>
              {/* Active dot indicator */}
              {active && (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-moss" aria-hidden="true" />
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
