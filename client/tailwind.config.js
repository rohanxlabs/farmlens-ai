/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx,js,jsx}",
  ],
  theme: {
    extend: {
      zIndex: {
        60: '60',
      },
      colors: {
        // ── Legacy tokens (kept for backward compatibility) ─────────────────
        paper:        '#F3F0E7',   // updated to new background
        'paper-card': '#FBFAF5',   // updated to new surface
        ink:          '#172019',   // updated to new text
        'ink-soft':   '#70766E',   // updated to new text-muted
        moss:         '#173B2A',   // updated to new primary
        'moss-deep':  '#0F2A1D',
        'moss-soft':  '#DCE8D8',   // updated to new primary-soft
        rust:         '#A94D3F',   // updated to new danger
        'rust-soft':  '#F3E0DC',
        gold:         '#B78635',   // updated to new warning
        'gold-soft':  '#F3E7C4',
        sky:          '#3D5E7A',
        'sky-deep':   '#2A4457',
        'sky-soft':   '#DCE6EC',
        line:         'rgba(23,59,42,0.10)',  // updated to new border

        // ── New semantic tokens ──────────────────────────────────────────────
        'fl-bg':            '#F3F0E7',
        'fl-surface':       '#FBFAF5',
        'fl-glass':         'rgba(255,255,255,0.58)',
        'fl-primary':       '#173B2A',
        'fl-primary-soft':  '#DCE8D8',
        'fl-text':          '#172019',
        'fl-muted':         '#70766E',
        'fl-border':        'rgba(23,59,42,0.10)',
        'fl-border-glass':  'rgba(255,255,255,0.65)',
        'fl-success':       '#4D8058',
        'fl-warning':       '#B78635',
        'fl-danger':        '#A94D3F',
      },
      fontFamily: {
        display: ['Fraunces', 'serif'],
        sans: ['"Work Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      borderRadius: {
        'card':  '18px',
        'panel': '22px',
        'modal': '24px',
      },
      boxShadow: {
        'card':     '0 8px 30px rgba(23,59,42,0.05)',
        'glass':    '0 12px 40px rgba(23,59,42,0.08)',
        'glass-lg': '0 16px 50px rgba(23,59,42,0.12)',
        'nav':      '0 -1px 0 rgba(23,59,42,0.06), 0 -8px 24px rgba(23,59,42,0.06)',
      },
      backdropBlur: {
        'glass':    '18px',
        'glass-lg': '24px',
      },
      transitionDuration: {
        '200': '200ms',
        '250': '250ms',
      },
    },
  },
  plugins: [],
}
