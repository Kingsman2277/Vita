import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGoals } from '../hooks/useGoals'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { parseDateLocal } from '../lib/bodyAnalysis'
import { filterByMonth } from '../lib/dateFilters'
import { ColorCard } from './ui'

/**
 * Shared live Body Goal progress card — used on Summary (Wealth → Insights).
 * Pulls from useWeightLogs so the number shown is always the latest
 * logged weight, never the frozen `current_weight` on the goals row.
 * A sage card (sage = health / on track): the weight printed, the month's
 * weigh-ins as a pen line, and the pace in words. The rate is computePace's
 * 4-week fit, the same number Health → Progress shows.
 */
export default function BodyGoalProgressCard({ anchorMonth } = {}) {
  const navigate = useNavigate()
  const { bodyGoal } = useGoals()
  const { logs: weightLogs, computePace, staleDays, latest } = useWeightLogs()

  const bodyData = bodyGoal?.data
  const targetDate = bodyGoal?.target_date
  const targetWeight = Number(bodyData?.target_weight) || null
  // Latest logged weight is the source of truth; fall back to the
  // legacy frozen field only when there are no entries yet.
  const currentWeight = latest?.weight ?? (bodyData?.current_weight ? Number(bodyData.current_weight) : null)

  const pace = useMemo(
    () => computePace({ target_weight: targetWeight, target_date: targetDate }),
    [computePace, targetWeight, targetDate]
  )

  // Sparkline: the month the caller is viewing (Summary) or the current month (Goals).
  const monthWeights = useMemo(() => {
    const now = anchorMonth ? null : new Date()
    const y = anchorMonth?.year ?? now.getFullYear()
    const m = anchorMonth?.month ?? now.getMonth()
    return filterByMonth(weightLogs, y, m, 'date')
  }, [weightLogs, anchorMonth])

  const showStale = staleDays != null && staleDays >= 3

  if (!bodyData && weightLogs.length === 0) return null

  const slope = pace?.slopePerDay
  const perWeek = slope != null ? Math.abs(slope * 7) : null
  const rate = perWeek == null
    ? null
    : perWeek < 0.05
      ? 'Holding steady · last 4 weeks'
      : `${slope < 0 ? 'Down' : 'Up'} about ${perWeek.toFixed(1)} lb a week · last 4 weeks`
  const toGo = targetWeight != null && currentWeight != null ? Math.abs(currentWeight - targetWeight) : null

  return (
    <ColorCard
      as="button"
      type="button"
      tone="sage"
      tilt={-0.6}
      tapeX="22%"
      tapeTilt={-3}
      onClick={() => navigate('/body-goals')}
      aria-label={`Open Body Goals. Current ${currentWeight != null ? `${currentWeight.toFixed(1)} lbs` : 'not set'}${targetWeight ? `, target ${targetWeight} lbs` : ''}.`}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="nb-kicker">Body goal</span>
        <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
        </svg>
      </span>

      <span className="flex items-end justify-between gap-3 mt-1.5">
        <span className="nb-figure text-[46px] tabular-nums">
          {currentWeight != null ? currentWeight.toFixed(1) : '—'}
          {currentWeight != null && <span className="text-[18px] tracking-normal ml-1">lb</span>}
        </span>
        {targetWeight && (
          <span className="text-right text-[14px] font-semibold leading-snug pb-1 tabular-nums">
            {toGo != null && <span className="block text-[17px] font-extrabold">{toGo.toFixed(1)} lb to go</span>}
            <span className="block opacity-90">
              to {targetWeight}
              {targetDate && ` by ${new Date(targetDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}
            </span>
          </span>
        )}
      </span>

      {rate && <span className="block text-[14px] font-semibold mt-2">{rate}</span>}

      <span className="block mt-3">
        <Sparkline points={monthWeights.map(w => Number(w.weight))} targetWeight={targetWeight} />
      </span>

      <span className="block nb-hand text-[22px] text-inherit mt-2">
        {paceWords(pace, targetWeight)}
      </span>

      {showStale && (
        <span className="block text-[13.5px] font-bold mt-1.5">
          Last logged {staleDays} days ago
        </span>
      )}
    </ColorCard>
  )
}

/** The pace in words, from computePace's status and projected date. */
function paceWords(pace, targetWeight) {
  if (!targetWeight) return 'set a target to track pace'
  if (!pace) return ''
  if (typeof pace.label === 'string' && pace.label.startsWith('Goal reached')) return `you've reached ${targetWeight}, nice work`
  const d = pace.projectedDate ? parseDateLocal(pace.projectedDate) : null
  const when = d
    ? d.toLocaleDateString('en-US', Math.abs(d - new Date()) > 300 * 86400000 ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' })
    : null
  if (pace.status === 'green' && when) return `on this pace: ${targetWeight} by about ${when}`
  if (pace.status === 'yellow' && when) return `a little behind: about ${when}`
  if (pace.status === 'red') return when ? `off pace: about ${when}, after the goal date` : 'off pace: the trend is moving away from it'
  return 'a few more weigh-ins and a date shows up'
}

function Sparkline({ points, targetWeight }) {
  if (!points || points.length < 2) {
    return (
      <span className="flex items-center text-[13px] font-medium opacity-90" style={{ height: 44 }}>
        Log two or more entries this month for a trend
      </span>
    )
  }
  const width = 300
  const height = 44
  const min = Math.min(...points, targetWeight || Infinity)
  const max = Math.max(...points, targetWeight || -Infinity)
  const range = max - min || 1
  const step = width / (points.length - 1)
  const y = v => height - ((v - min) / range) * (height - 10) - 5
  const d = points.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const targetY = targetWeight ? y(targetWeight) : null
  // The orange "latest" dot is HTML so it stays round however wide the card.
  const lastTop = (y(points[points.length - 1]) / height) * 100
  return (
    <span className="relative block" style={{ height }}>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" className="block overflow-visible">
        {targetY != null && (
          <line x1={0} x2={width} y1={targetY} y2={targetY} stroke="currentColor" strokeWidth={1.4} strokeDasharray="2 5" strokeLinecap="round" opacity={0.75} vectorEffect="non-scaling-stroke" />
        )}
        <path d={d} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        aria-hidden="true"
        className="absolute w-[10px] h-[10px] rounded-full -translate-x-1/2 -translate-y-1/2"
        style={{ left: '100%', top: `${lastTop}%`, background: 'var(--wi-orange-fill)', border: '1.5px solid currentColor' }}
      />
    </span>
  )
}
