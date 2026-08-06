import type { ReactNode } from 'react'

interface SignalChipProps {
  icon: ReactNode
  label: string
  className?: string
}

export default function SignalChip({ icon, label, className = '' }: SignalChipProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-moss-soft border border-line text-[11px] font-mono text-ink-soft ${className}`}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </span>
  )
}
