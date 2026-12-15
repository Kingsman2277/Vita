import { useEffect, useMemo, useRef, useState } from 'react'
import { parseDateLocal } from '../lib/bodyAnalysis'

/**
 * Weight trend, drawn in pen on the notebook page (redesign D × C).
 *  - `smoothed`: [{ date, weight, avg }]  (raw weight + 7-day average)
 *  - `milestones`: [{ weight, date }]     sage marks with the weight printed
 *  - `targetWeight`: a dashed sage goal line, labelled "178 goal"
 *  - `projectedDate`: where the 4-week pace reaches the goal; a dashed
 *    pen line runs from the latest weigh-in towards it
 *  - `showMood`, `logs`: kept for callers; mood is shown on the weigh-in
 *    rows instead of as a second line here
 * The pen line is the 7-day average, the faint dots are the weigh-ins,
 * and the orange dot is the latest one. Touch or hover to read a point.
 */
const DAY = 24 * 60 * 60 * 1000
const PAD = { top: 16, right: 14, bottom: 24, left: 34 }

function niceStep(raw) {
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow
}

function shortDate(t) {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// eslint-disable-next-line no-unused-vars
export default function WeightChart({ smoothed, milestones = [], targetWeight, showMood = false, logs = [], projectedDate = null, height = 210 }) {
  const wrapRef = useRef(null)
  const [width, setWidth] = useState(340)
  const [hover, setHover] = useState(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(Math.max(200, Math.round(el.getBoundingClientRect().width)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const data = useMemo(() => {
    if (!smoothed || smoothed.length === 0) return []
    return smoothed.map(p => ({
      date: p.date,
      t: parseDateLocal(p.date).getTime(),
      weight: Number(p.weight),
      avg: p.avg != null ? Number(p.avg) : null,
    }))
  }, [smoothed])

  if (data.length === 0) {
    return (
      <div ref={wrapRef} className="grid place-items-center text-center" style={{ height: 160 }}>
        <p className="nb-hand text-[24px] text-pen-2">your line starts with the first weigh-in</p>
      </div>
    )
  }

  const goal = Number(targetWeight)
  const hasGoal = isFinite(goal) && goal > 0
  const first = data[0]
  const last = data[data.length - 1]

  // x: from the first weigh-in to the latest, plus room for the projection
  // (at most half the history, so the line you've drawn stays readable).
  let t0 = first.t
  let t1 = last.t
  if (t1 - t0 < 6 * DAY) { t0 -= 3 * DAY; t1 += 3 * DAY }
  let proj = null
  const projT = projectedDate ? parseDateLocal(projectedDate)?.getTime() : null
  if (hasGoal && projT && projT > last.t) {
    const cap = last.t + Math.max((last.t - first.t) * 0.5, 10 * DAY)
    const endT = Math.min(projT, cap)
    const frac = (endT - last.t) / (projT - last.t)
    proj = { t: endT, w: last.weight + (goal - last.weight) * frac, reaches: endT === projT }
    t1 = Math.max(t1, endT)
  }

  // y: every weigh-in and the goal, with a little air.
  const values = data.flatMap(d => (d.avg != null ? [d.weight, d.avg] : [d.weight]))
  if (hasGoal) values.push(goal)
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  const air = Math.max(0.8, (hi - lo) * 0.1)
  lo -= air
  hi += air

  const w = width
  const h = height
  const iw = w - PAD.left - PAD.right
  const ih = h - PAD.top - PAD.bottom
  const x = t => PAD.left + ((t - t0) / (t1 - t0 || 1)) * iw
  const y = v => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * ih

  const step = niceStep((hi - lo) / 4)
  const ticks = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Number(v.toFixed(2)))

  const avgPts = data.filter(d => d.avg != null)
  const line = avgPts.map((d, i) => `${i ? 'L' : 'M'} ${x(d.t).toFixed(1)} ${y(d.avg).toFixed(1)}`).join(' ')
  const goalY = hasGoal ? y(goal) : null

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * w
    let best = 0
    let bestD = Infinity
    data.forEach((d, i) => {
      const dd = Math.abs(x(d.t) - px)
      if (dd < bestD) { bestD = dd; best = i }
    })
    setHover(best)
  }
  const hp = hover != null ? data[hover] : null

  const summary = `Weight trend from ${shortDate(first.t)} to ${shortDate(last.t)}: ${first.weight.toFixed(1)} lb to ${last.weight.toFixed(1)} lb${hasGoal ? `, goal ${goal} lb` : ''}.`

  return (
    <div ref={wrapRef} className="relative w-full select-none" style={{ height: h }}>
      <svg
        role="img"
        aria-label={summary}
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="block overflow-visible touch-pan-y"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* y labels, printed small; the graph paper is the grid */}
        {ticks.map(v => (
          <text key={v} x={PAD.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize="10.5" fontWeight="600" fill="var(--wi-muted)" className="tabular-nums">
            {Number.isInteger(v) ? v : v.toFixed(1)}
          </text>
        ))}

        {/* goal line */}
        {goalY != null && (
          <g>
            <line x1={PAD.left} x2={w - PAD.right} y1={goalY} y2={goalY} stroke="var(--wi-sage)" strokeWidth="1.6" strokeDasharray="2 5" strokeLinecap="round" />
            <text x={w - PAD.right} y={goalY - 6} textAnchor="end" fontSize="11.5" fontWeight="800" fill="var(--wi-sage)">
              {goal} goal
            </text>
          </g>
        )}

        {/* weigh-ins, faint */}
        {data.map(d => (
          <circle key={d.date} cx={x(d.t)} cy={y(d.weight)} r="2.2" fill="var(--nb-pen-soft)" />
        ))}

        {/* the trend, in pen */}
        {avgPts.length > 1 && (
          <path className="nb-draw" pathLength="600" d={line} fill="none" stroke="var(--nb-pen)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* pace projection towards the goal */}
        {proj && (
          <path d={`M ${x(last.t)} ${y(last.weight)} L ${x(proj.t)} ${y(proj.w)}`} fill="none" stroke="var(--nb-pen)" strokeWidth="1.6" strokeDasharray="4 5" strokeLinecap="round" opacity="0.7" />
        )}
        {proj && !proj.reaches && (
          <path d={`M ${x(proj.t) - 6} ${y(proj.w) - 4} L ${x(proj.t)} ${y(proj.w)} L ${x(proj.t) - 6} ${y(proj.w) + 4}`} fill="none" stroke="var(--nb-pen)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
        )}

        {/* milestones */}
        {milestones.map(m => {
          const p = data.find(d => d.date === m.date)
          if (!p) return null
          return (
            <g key={`${m.date}-${m.weight}`}>
              <circle cx={x(p.t)} cy={y(p.weight)} r="4.5" fill="var(--wi-sage-fill)" stroke="var(--wi-bg)" strokeWidth="1.5" />
              <text x={x(p.t)} y={y(p.weight) - 9} textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--wi-sage)">{m.weight}</text>
            </g>
          )
        })}

        {/* the latest weigh-in */}
        <circle cx={x(last.t)} cy={y(last.weight)} r="5.5" fill="var(--wi-orange-fill)" stroke="var(--wi-bg)" strokeWidth="2" />

        {/* x labels */}
        <text x={x(first.t)} y={h - 6} textAnchor="start" fontSize="10.5" fontWeight="600" fill="var(--wi-muted)">{shortDate(first.t)}</text>
        <text x={x(last.t)} y={h - 6} textAnchor={proj && x(proj.t) - x(last.t) > 40 ? 'middle' : 'end'} fontSize="10.5" fontWeight="600" fill="var(--wi-muted)">{shortDate(last.t)}</text>

        {/* reading a point */}
        {hp && (
          <g pointerEvents="none">
            <line x1={x(hp.t)} x2={x(hp.t)} y1={PAD.top} y2={h - PAD.bottom} stroke="var(--nb-pen-soft)" strokeWidth="1.4" />
            <circle cx={x(hp.t)} cy={y(hp.weight)} r="5" fill="none" stroke="var(--nb-pen)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hp && (
        <div
          aria-hidden="true"
          className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-[8px] border-[1.4px] border-pen bg-card px-2 py-0.5 text-[12.5px] font-bold text-fg tabular-nums pointer-events-none"
          style={{ left: Math.min(Math.max(x(hp.t), 56), w - 56), transform: 'translate(-50%, -70%)' }}
        >
          {hp.weight.toFixed(1)} lb · {shortDate(hp.t)}
        </div>
      )}
    </div>
  )
}
