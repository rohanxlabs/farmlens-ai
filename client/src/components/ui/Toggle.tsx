interface ToggleProps {
  checked: boolean
  onChange: (next: boolean) => void
  label?: string
}

export default function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`
        relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent
        transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss
        ${checked ? 'bg-moss' : 'bg-line'}
      `}
    >
      <span
        className={`
          inline-block h-4 w-4 rounded-full bg-paper-card shadow transition-transform duration-200
          ${checked ? 'translate-x-4' : 'translate-x-0'}
        `}
      />
    </button>
  )
}
