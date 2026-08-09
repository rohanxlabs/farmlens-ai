import type { ButtonHTMLAttributes } from 'react'

/**
 * Design-system button primitive.
 *
 * Variants:
 *   primary   — filled deep green (main CTA)
 *   secondary — outlined deep green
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
    'bg-moss text-paper-card font-semibold hover:bg-moss-deep focus-visible:ring-moss-deep disabled:opacity-50 transition-all duration-200 hover:-translate-y-px active:translate-y-0',
  secondary:
    'border border-moss text-moss bg-transparent hover:bg-moss-soft focus-visible:ring-moss disabled:opacity-50 transition-colors duration-200',
  ghost:
    'text-ink-soft bg-transparent hover:text-ink focus-visible:ring-moss disabled:opacity-40 transition-colors duration-200',
  danger:
    'border border-rust text-rust bg-transparent hover:bg-rust-soft focus-visible:ring-rust disabled:opacity-50 transition-colors duration-200',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'px-5 py-3 text-sm rounded-xl min-h-[44px]',
  sm: 'px-3 py-2 text-xs rounded-xl min-h-[36px]',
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
        'inline-flex items-center justify-center font-sans',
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
