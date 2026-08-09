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
  { label: 'Home',    icon: '⌂',  href: '/dashboard', activePaths: ['/field-setup', '/fields'] },
  { label: 'Map',     icon: '◫',  href: '/map' },
  { label: 'Scan',    icon: '◉',  href: '' },   // action-only — no active destination
  { label: 'Chat',    icon: '✦',  href: '/chat' },
  { label: 'Profile', icon: '◯',  href: '/profile' },
]

/** Authenticated-only persistent floating glass bottom navigation. */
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
      className="fixed bottom-0 left-0 right-0 z-50"
      aria-label="Main navigation"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* Floating glass pill container */}
      <div
        className="mx-4 mb-3 rounded-[26px] overflow-hidden"
        style={{
          background: 'rgba(243, 240, 231, 0.78)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.70)',
          boxShadow: '0 8px 32px rgba(23,59,42,0.12), 0 1px 0 rgba(255,255,255,0.8) inset',
        }}
      >
        <div className="flex items-stretch max-w-2xl mx-auto">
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
                  relative flex-1 flex flex-col items-center justify-center gap-1 pt-3 pb-3 min-h-[58px]
                  transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset
                  focus-visible:ring-moss
                `}
              >
                {isScan ? (
                  /* Scan CTA — elevated green circle */
                  <span
                    className="w-11 h-11 -mt-5 rounded-full flex items-center justify-center shadow-lg flex-shrink-0 transition-transform duration-200 hover:scale-105 active:scale-95"
                    style={{ background: '#173B2A' }}
                    aria-hidden="true"
                  >
                    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <circle cx="10" cy="10" r="8" stroke="#FBFAF5" strokeWidth="1.5"/>
                      <circle cx="10" cy="10" r="4" fill="#FBFAF5"/>
                    </svg>
                  </span>
                ) : (
                  <span
                    className="flex items-center justify-center w-6 h-6 transition-all duration-200"
                    aria-hidden="true"
                    style={{
                      fontSize: active ? '17px' : '16px',
                      color: active ? '#173B2A' : '#70766E',
                    }}
                  >
                    {item.icon}
                  </span>
                )}
                <span
                  className="font-mono text-[9px] uppercase tracking-wide leading-none transition-all duration-200"
                  style={{
                    color: active && !isScan ? '#173B2A' : '#70766E',
                    fontWeight: active && !isScan ? 600 : 400,
                  }}
                >
                  {item.label}
                </span>
                {/* Active indicator dot */}
                {active && !isScan && (
                  <span
                    className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                    style={{ background: '#173B2A' }}
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
