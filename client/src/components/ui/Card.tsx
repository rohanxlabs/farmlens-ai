import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  padding?: string
  className?: string
  /** Use glass effect instead of solid surface */
  glass?: boolean
}

export default function Card({ children, padding = 'p-5', className = '', glass = false }: CardProps) {
  if (glass) {
    return (
      <div
        className={`card-glass ${padding} ${className}`}
      >
        {children}
      </div>
    )
  }
  return (
    <div
      className={`card ${padding} ${className}`}
    >
      {children}
    </div>
  )
}
