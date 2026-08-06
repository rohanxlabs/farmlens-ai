import type { ButtonHTMLAttributes } from 'react'

/**
 * Design-system button primitive.
 *
 * Variants:
 *   primary   — filled moss green (main CTA)
 *   secondary — outlined moss green
 *   ghost     — text-only, used for nav/inline actions
 *   danger    — outlined rust red (destructive actions like log out)
 *
 * Size:
 *   md (default) — py-3 text-sm, used for most page-level buttons
 *   sm           — py-2 text-xs, used inside cards / header actions
 */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize    = 'md' | 'sm'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-moss text-paper-card font-semibold focus-visible:ring-moss-deep disabled:opacity-50',
  secondary:
    'border border-moss text-moss bg-transparent focus-visible:ring-moss disabled:opacity-50',
  ghost:
    'text-ink-soft bg-transparent focus-visible:ring-moss disabled:opacity-40',
  danger:
    'border border-rust text-rust bg-transparent focus-visible:ring-rust disabled:opacity-50',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'px-5 py-3 text-sm rounded-xl',
  sm: 'px-3 py-2 text-xs rounded-xl',
}

export default function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={[
        'inline-flex items-center justify-center font-sans transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </button>
  )
}
