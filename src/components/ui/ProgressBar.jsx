// Tones carry meaning: accent = money going out, sage = on track,
// mustard = savings or close to a limit, danger = over.
const TONES = { accent: 'bg-accent-fill', sage: 'bg-sage-fill', mustard: 'bg-mustard-fill', danger: 'bg-danger' }

export default function ProgressBar({ value = 0, max = 100, tone = 'accent', className = '' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div
      className={`h-1.5 rounded-full bg-card-2 overflow-hidden ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full wi-fill-x transition-[width] duration-300 ${TONES[tone] || TONES.accent}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
