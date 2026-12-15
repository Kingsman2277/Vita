import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { AreaChart, Button, ColorCard, IconButton, Scribble, SectionHeader } from './ui'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { useGoals } from '../hooks/useGoals'

/**
 * Full-screen confirmation after the last exercise of the day is ticked
 * (docs/redesign §6.3), as a fresh page of the notebook: a big sage tick
 * drawn in, the summary on a taped-in sage card, the numbers printed.
 *
 * Everything here comes from data the app already tracks. The reference
 * images show duration, calories burned and heart rate — none of which
 * exist in workout_logs, so none of them appear.
 */

// `sets_reps` is free text on workout_templates: "3 x 10", "3x10",
// "4 sets x 8". Parse defensively and let the caller hide any figure we
// could not derive rather than printing a confident wrong number.
function parseSetsReps(text) {
  const m = String(text || '').match(/(\d+)\s*(?:sets?)?\s*[x×]\s*(\d+)/i)
  if (!m) return null
  const sets = Number(m[1])
  const reps = Number(m[2])
  if (!sets || !reps) return null
  return { sets, reps }
}

function SummaryCell({ label, value, wide = false }) {
  return (
    <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <p className="text-[13px] font-semibold opacity-85">{label}</p>
      <p className="text-[18px] font-bold tabular-nums mt-0.5 leading-snug">{value}</p>
    </div>
  )
}

// A wobbly pen circle with a tick that draws itself in.
function BigTick() {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className="w-[104px] h-[104px]">
      <path
        d="M50 6 C 76 5, 95 24, 94 50 C 93 77, 74 95, 49 94 C 23 93, 6 75, 7 49 C 8 25, 26 8, 53 7"
        fill="var(--wi-sage-soft)"
        stroke="var(--wi-sage)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path className="nb-draw" d="M28 52 L44 68 L74 32" fill="none" stroke="var(--wi-sage)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function WorkoutComplete({ open, onClose, exercises = [], dayLabel, dateLabel, streak = 0, weekStats }) {
  const { logs } = useWeightLogs()
  const { bodyGoal } = useGoals()

  const summary = useMemo(() => {
    let sets = 0
    let reps = 0
    let volume = 0
    let parsedAll = exercises.length > 0
    let top = null

    for (const ex of exercises) {
      const parsed = parseSetsReps(ex.sets_reps)
      if (!parsed) { parsedAll = false; continue }
      sets += parsed.sets
      reps += parsed.sets * parsed.reps
      const weight = Number(ex.weight_used)
      if (isFinite(weight) && weight > 0) {
        volume += parsed.sets * parsed.reps * weight
        if (!top || weight > top.weight) top = { weight, name: ex.exercise_name }
      }
    }

    return { sets, reps, volume, parsedAll, top }
  }, [exercises])

  const series = useMemo(() => {
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - 90)
    return logs
      .filter(l => new Date(`${l.date}T00:00:00`) >= cutoff)
      .map(l => ({ d: l.date.slice(5), lb: Number(l.weight) }))
      .filter(p => isFinite(p.lb))
  }, [logs])

  if (!open) return null

  const target = Number(bodyGoal?.target_weight)
  const latest = series.length ? series[series.length - 1].lb : null
  const sinceFirst = series.length > 1 ? latest - series[0].lb : null

  return createPortal(
    <div className="nb-sheet fixed inset-0 z-[110] bg-bg overflow-y-auto" role="dialog" aria-modal="true" aria-label="Workout logged">
      {/* The page's red margin line (phones), as on every other page. */}
      <i aria-hidden="true" className="md:hidden fixed top-0 bottom-0 w-[1.5px] pointer-events-none" style={{ left: 'calc(env(safe-area-inset-left, 0px) + 18px)', background: 'var(--nb-margin)' }} />

      <div
        className="relative mx-auto w-full max-w-[640px] pl-[30px] pr-[18px] md:px-10 pb-8"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
      >
        <div className="flex justify-end">
          <IconButton
            label="Close"
            onClick={onClose}
            icon={
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            }
          />
        </div>

        <div className="flex flex-col items-center text-center pb-8">
          <BigTick />
          <h1 className="nb-hand text-[50px] leading-[1] mt-4">Workout logged!</h1>
          <Scribble width={210} className="mx-auto mt-1" />
          <p className="text-[16px] text-muted mt-3">
            {dateLabel} session done{streak > 0 && <> · <span className="font-semibold text-fg tabular-nums">{streak}-day streak</span></>}
          </p>
        </div>

        <div className="flex flex-col gap-8">
          <ColorCard tone="sage" tilt={-1}>
            <p className="nb-kicker">{dayLabel ? `${dayLabel} · summary` : 'Workout summary'}</p>
            <p className="nb-figure text-[56px] mt-1.5">
              {exercises.length}<span className="text-[24px] tracking-normal">/{exercises.length}</span>
            </p>
            <p className="text-[14px] font-semibold mt-1">exercises done</p>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 mt-5 pt-4 border-t border-white/25">
              {summary.parsedAll && <SummaryCell label="Sets finished" value={`${summary.sets} sets`} />}
              {summary.parsedAll && <SummaryCell label="Total reps" value={summary.reps.toLocaleString()} />}
              {summary.volume > 0 && (
                <SummaryCell label="Volume" value={`${Math.round(summary.volume).toLocaleString()} lb`} />
              )}
              {weekStats && (
                <SummaryCell label="This week" value={`${weekStats.completedCount} of ${weekStats.days.length} days`} />
              )}
              {summary.top && (
                <SummaryCell wide label="Top weight" value={`${summary.top.weight} lb · ${summary.top.name}`} />
              )}
            </div>
          </ColorCard>

          {/* Streak and today's weight on the ruled lines. */}
          <div className="grid grid-cols-2 border-y border-divider">
            <div className="py-3 pr-3">
              <p className="wi-label">Streak</p>
              <p className="text-[24px] font-extrabold tabular-nums mt-0.5">{streak} <span className="text-[15px] font-semibold text-muted">{streak === 1 ? 'day' : 'days'}</span></p>
            </div>
            {latest != null && (
              <div className="py-3 pl-4 border-l border-divider">
                <p className="wi-label">Weight</p>
                <p className="text-[24px] font-extrabold tabular-nums mt-0.5">{latest.toFixed(1)} <span className="text-[15px] font-semibold text-muted">lb</span></p>
              </div>
            )}
          </div>

          {series.length > 1 && (
            <section>
              <SectionHeader
                plain
                title="Body weight"
                meta={sinceFirst != null ? `${sinceFirst < 0 ? '−' : '+'}${Math.abs(sinceFirst).toFixed(1)} lb over 90 days` : undefined}
              />
              <AreaChart
                data={series}
                xKey="d"
                yKey="lb"
                showAxis={false}
                height={150}
                refLine={isFinite(target) ? { y: target, label: `Goal ${target}` } : undefined}
                className="mt-2"
              />
            </section>
          )}

          <Button full onClick={onClose}>Done</Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
