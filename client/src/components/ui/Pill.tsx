import type { ReactNode } from 'react'

type PillVariant = 'low' | 'medium' | 'high'

const variantClasses: Record<PillVariant, string> = {
  low:    'bg-moss-soft  text-moss-deep',
  medium: 'bg-gold-soft  text-gold',
  high:   'bg-rust-soft  text-rust',
}

interface PillProps {
  children: ReactNode
  variant: PillVariant
  className?: string
}

export default function Pill({ children, variant, className = '' }: PillProps) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium font-sans ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  )
}
