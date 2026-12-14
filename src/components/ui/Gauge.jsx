// Half-circle instrument gauge (Warm Instrument, spec page 1).
//
// `value` (0–1) is the filled arc; `marker` (0–1) is a tick drawn across
// the arc, e.g. where pace says spending should be today. The arc fills
// from empty on arrival (off under reduced motion). Children are centred
// in the bowl of the arc.
const W = 300
const STROKE = 30
const R = (W - STROKE) / 2 - 4
const CX = W / 2
const CY = R + STROKE / 2 + 18
const H = CY + STROKE / 2

function point(t, r = R) {
  // t = 0 at the left end, 1 at the right end, along the top half.
  const a = Math.PI * (1 - t)
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)]
}

const ARC = `M ${point(0).join(' ')} A ${R} ${R} 0 0 1 ${point(1).join(' ')}`

export default function Gauge({
  value = 0,
  marker,
  tone = 'accent',
  label,
  children,
  className = '',
}) {
  const v = Math.min(1, Math.max(0, Number(value) || 0))
  const fill = { accent: 'var(--wi-orange-fill)', sage: 'var(--wi-sage-fill)', mustard: 'var(--wi-mustard-fill)', danger: 'var(--wi-red)' }[tone]
  const track = { accent: 'var(--wi-orange-soft)', sage: 'var(--wi-sage-soft)', mustard: 'var(--wi-mustard-soft)', danger: 'var(--wi-red-soft)' }[tone]

  const ticks = [0.25, 0.5, 0.75].map(t => {
    const [x1, y1] = point(t, R + STROKE / 2 + 6)
    const [x2, y2] = point(t, R + STROKE / 2 + 16)
    return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--wi-muted-2)" strokeWidth={2} strokeLinecap="round" />
  })

  let markerLine = null
  if (marker != null && isFinite(marker)) {
    const m = Math.min(1, Math.max(0, marker))
    const [x1, y1] = point(m, R - STROKE / 2 - 2)
    const [x2, y2] = point(m, R + STROKE / 2 + 18)
    markerLine = <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--wi-sage)" strokeWidth={4} strokeLinecap="round" />
  }

  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible" role="img" aria-label={label}>
        {ticks}
        <path d={ARC} fill="none" stroke={track} strokeWidth={STROKE} strokeLinecap="round" />
        {v > 0 && (
          <path
            d={ARC}
            fill="none"
            stroke={fill}
            strokeWidth={STROKE}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100 100"
            strokeDashoffset={100 - v * 100}
            className="wi-arc"
          />
        )}
        {markerLine}
      </svg>
      {children && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center text-center px-10">
          {children}
        </div>
      )}
    </div>
  )
}
