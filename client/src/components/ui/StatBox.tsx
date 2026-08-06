interface StatBoxProps {
  value: string | number
  label: string
  className?: string
}

export default function StatBox({ value, label, className = '' }: StatBoxProps) {
  return (
    <div className={`flex flex-col items-center text-center ${className}`}>
      <span className="font-display text-3xl font-semibold text-ink leading-none">
        {value}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mt-1.5">
        {label}
      </span>
    </div>
  )
}
