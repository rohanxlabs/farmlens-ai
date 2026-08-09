import type { InputHTMLAttributes } from 'react'

/**
 * Design-system text input primitive.
 */
interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  /** If true, use the sky focus ring (e.g. weather search) instead of the default moss one */
  accentSky?: boolean
}

export default function Input({
  label,
  error,
  accentSky = false,
  className = '',
  id,
  ...rest
}: InputProps) {
  const focusRing = accentSky ? 'focus:ring-sky' : 'focus:ring-moss'

  return (
    <div className="flex flex-col gap-1.5">
      {label && id && (
        <label
          htmlFor={id}
          className="block font-mono text-[11px] uppercase tracking-widest text-ink-soft"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        {...rest}
        className={[
          'w-full bg-paper-card border rounded-xl px-4 py-2.5',
          'font-sans text-sm text-ink placeholder:text-ink-soft/70',
          'focus:outline-none focus:ring-2 transition-colors duration-200',
          'border-[rgba(23,59,42,0.12)] hover:border-[rgba(23,59,42,0.20)]',
          focusRing,
          error ? 'border-rust' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      />
      {error && (
        <p className="font-sans text-xs text-rust">{error}</p>
      )}
    </div>
  )
}
