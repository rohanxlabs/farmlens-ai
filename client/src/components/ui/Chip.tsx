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
        inline-flex items-center px-3 py-1.5 rounded-full font-mono text-[10.5px] uppercase tracking-wide
        border transition-colors duration-200
        ${active
          ? 'bg-moss text-paper-card border-moss shadow-sm'
          : 'bg-paper-card/80 text-ink-soft border-[rgba(23,59,42,0.10)] hover:border-moss/30 hover:text-ink'}
        ${className}
      `}
    >
      {children}
    </span>
  )
}
