import type { InputHTMLAttributes } from 'react'

/**
 * Design-system text input primitive.
 *
 * Applies the standard paper-theme input style used across FieldSetup,
 * WeatherDetail, FarmAdvisor, AuthModal, etc.
 *
 * Supports an optional `label` and `error` for accessible form fields.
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
  const focusRing = accentSky
    ? 'focus:ring-sky'
    : 'focus:ring-moss'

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
          'w-full bg-paper border border-line rounded-xl px-4 py-2.5',
          'font-sans text-sm text-ink placeholder:text-ink-soft',
          'focus:outline-none focus:ring-2',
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
