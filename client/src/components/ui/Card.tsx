import type { ReactNode } from 'react'

interface CardProps {
  children: ReactNode
  padding?: string
  className?: string
}

export default function Card({ children, padding = 'p-6', className = '' }: CardProps) {
  return (
    <div
      className={`bg-paper-card border border-line rounded-2xl ${padding} ${className}`}
    >
      {children}
    </div>
  )
}
