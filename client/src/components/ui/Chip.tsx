import type { ReactNode } from 'react'

interface ChipProps {
  children: ReactNode
  active?: boolean
  className?: string
}

export default function Chip({ children, active = false, className = '' }: ChipProps) {
  return (
    <span
      className={`
        inline-flex items-center px-3 py-1 rounded-full font-mono text-[11px] uppercase tracking-wide
        border transition-colors
        ${active
          ? 'bg-moss text-paper-card border-moss'
          : 'bg-transparent text-ink-soft border-line'}
        ${className}
      `}
    >
      {children}
    </span>
  )
}
