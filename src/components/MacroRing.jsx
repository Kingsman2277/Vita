import { memo } from 'react'

// Where the calories came from (redesign D × C): one pen ring split into
// protein, carbs and fat by their share of the calories (4 / 4 / 9 kcal a
// gram). Drawn in the card's own ink at three strengths, so it works on
// the sage card in light and dark; the printed rows beside it carry the
// numbers, so the ring never has to be read on colour alone.
const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 }
const STRENGTH = { protein: 1, carbs: 0.62, fat: 0.32 }

export function macroShares({ protein = 0, carbs = 0, fat = 0 }) {
  const kcal = {
    protein: Math.max(0, Number(protein) || 0) * KCAL_PER_G.protein,
    carbs: Math.max(0, Number(carbs) || 0) * KCAL_PER_G.carbs,
    fat: Math.max(0, Number(fat) || 0) * KCAL_PER_G.fat,
  }
  const total = kcal.protein + kcal.carbs + kcal.fat
  return {
    total,
    protein: total > 0 ? kcal.protein / total : 0,
    carbs: total > 0 ? kcal.carbs / total : 0,
    fat: total > 0 ? kcal.fat / total : 0,
  }
}

function MacroRing({ protein = 0, carbs = 0, fat = 0, size = 96, className = '' }) {
  const shares = macroShares({ protein, carbs, fat })
  const r = 40
  const C = 2 * Math.PI * r
  const gap = shares.total > 0 ? 2.5 : 0
  let start = 0
  const arcs = ['protein', 'carbs', 'fat'].map(key => {
    const len = shares[key] * C
    const arc = { key, len: Math.max(0, len - gap), start }
    start += len
    return arc
  }).filter(a => a.len > 0)

  const pct = k => Math.round(shares[k] * 100)
  const label = shares.total > 0
    ? `Calories from protein ${pct('protein')}%, carbs ${pct('carbs')}%, fat ${pct('fat')}%`
    : 'No macros logged'

  return (
    <svg role="img" aria-label={label} viewBox="0 0 100 100" className={`shrink-0 ${className}`} style={{ width: size, height: size }}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="10" opacity="0.18" />
      {arcs.map(a => (
        <circle
          key={a.key}
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={STRENGTH[a.key]}
          strokeWidth="10"
          strokeLinecap="butt"
          strokeDasharray={`${a.len} ${C}`}
          strokeDashoffset={-a.start}
          transform="rotate(-90 50 50)"
        />
      ))}
    </svg>
  )
}

export default memo(MacroRing)
