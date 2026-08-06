import { useId } from 'react'

interface TrendChartProps {
  /** Primary data points — values to plot (e.g. health scores 0-100) */
  points: number[]
  /** Optional secondary data series rendered as a dashed line */
  secondaryPoints?: number[]
  /** When true, renders a small "SIMULATED" badge in the top-right corner */
  simulated?: boolean
  /** Chart height in px (default 80) */
  height?: number
  className?: string
}

function normalize(points: number[], min: number, max: number, h: number, pad: number): string {
  const range = max - min || 1
  const w = 100 / (points.length - 1 || 1)
  return points
    .map((p, i) => {
      const x = i * w
      const y = pad + ((max - p) / range) * (h - pad * 2)
      return `${x},${y}`
    })
    .join(' ')
}

export default function TrendChart({
  points,
  secondaryPoints,
  simulated = false,
  height = 80,
  className = '',
}: TrendChartProps) {
  // useId must be called unconditionally before any early return (Rules of Hooks)
  const gradientId = useId().replace(/:/g, '')

  if (points.length < 2) return null

  const allValues = [
    ...points,
    ...(secondaryPoints ?? []),
  ]
  const min = Math.min(...allValues)
  const max = Math.max(...allValues)
  const pad = 6

  const primaryPath = normalize(points, min, max, height, pad)
  const secondaryPath = secondaryPoints && secondaryPoints.length >= 2
    ? normalize(secondaryPoints, min, max, height, pad)
    : null

  // Build the gradient fill area: polyline path → close to bottom
  const lastX = 100
  const firstX = 0
  const bottomY = height - pad
  const fillPath = `${primaryPath} ${lastX},${bottomY} ${firstX},${bottomY}`

  return (
    <div className={`relative ${className}`} style={{ height }}>
      <svg
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        width="100%"
        height={height}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#41573A" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#41573A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Gradient fill under primary line */}
        <polygon
          points={fillPath}
          fill={`url(#${gradientId})`}
        />

        {/* Primary line */}
        <polyline
          points={primaryPath}
          fill="none"
          stroke="#41573A"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Secondary dashed line */}
        {secondaryPath && (
          <polyline
            points={secondaryPath}
            fill="none"
            stroke="#B8912B"
            strokeWidth="1.5"
            strokeDasharray="3 2"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {/* Simulated badge */}
      {simulated && (
        <span className="absolute top-1 right-1 font-mono text-[9px] uppercase tracking-widest text-ink-soft bg-gold-soft border border-line px-1.5 py-0.5 rounded">
          Simulated
        </span>
      )}
    </div>
  )
}
