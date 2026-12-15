import { useState, useMemo, useEffect, useId } from 'react'
import toast from 'react-hot-toast'
import SkeletonLoader from '../components/SkeletonLoader'
import JumpToTodayButton from '../components/JumpToTodayButton'
import DayPicker from '../components/DayPicker'
import ProgramEditor from '../components/ProgramEditor'
import WorkoutComplete from '../components/WorkoutComplete'
import {
  AppHeader, Button, ColorCard, Group, HandBox, MonthPill, SectionHeader,
} from '../components/ui'
import { useWorkoutLogs } from '../hooks/useWorkoutLogs'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { getToday } from '../lib/helpers'

// Health · Training (redesign D × C: notebook words, printed numbers).
// The day's session on a taped-in sage card with a bar per exercise and a
// button to the next one; the plan on the ruled lines, one printed chip
// per set, ticked in sage once the exercise is done; the week at the end.

const DOW_LABEL = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' }
const DOW_LABEL_LONG = {
  1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday',
  5: 'Friday', 6: 'Saturday', 7: 'Sunday',
}
const DOW_LETTER = { 1: 'M', 2: 'T', 3: 'W', 4: 'T', 5: 'F', 6: 'S', 7: 'S' }

const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

function parseISODateLocal(s) {
  if (!s) return null
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Mon=1 .. Sun=7 — matches the schema and useWorkoutLogs.
function isoDayOfWeek(date) {
  const dow = date.getDay()
  return dow === 0 ? 7 : dow
}

function formatLongDate(iso) {
  const d = parseISODateLocal(iso)
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

// `sets_reps` is free text ("3 x 10", "3x10", "4 sets x 8"); the same
// defensive parse as WorkoutComplete. Anything else is shown as written.
function parseSetsReps(text) {
  const m = String(text || '').match(/(\d+)\s*(?:sets?)?\s*[x×]\s*(\d+)/i)
  if (!m) return null
  const sets = Number(m[1])
  const reps = Number(m[2])
  if (!sets || !reps) return null
  return { sets, reps }
}

// One printed chip per set: "135 × 8" when the weight is a plain number
// (the log keeps one weight per exercise, so every set shows it), "8 reps"
// otherwise. A weight that isn't a number ("lvl 8") is kept as written.
function setChips(ex) {
  const parsed = parseSetsReps(ex.sets_reps)
  const w = String(ex.weight_used ?? '').trim()
  const num = w.match(/^(\d+(?:\.\d+)?)\s*(lbs?|kg)?$/i)
  const other = w && !num ? w : null
  if (!parsed) return { sets: null, chips: ex.sets_reps ? [ex.sets_reps] : [], other }
  const unit = num?.[2]?.toLowerCase() === 'kg' ? ' kg' : ''
  const label = num ? `${num[1]}${unit} × ${parsed.reps}` : `${parsed.reps} reps`
  const chips = parsed.sets <= 10 ? Array(parsed.sets).fill(label) : [`${parsed.sets} × ${label}`]
  return { sets: parsed.sets, chips, other }
}

export default function Workout() {
  const today = new Date()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const [selectedDay, setSelectedDay] = useState(today.getDate())

  // Reset day when month changes — same pattern as Food/Finance.
  const monthKey = `${selectedMonth.year}-${selectedMonth.month}`
  const [prevMonthKey, setPrevMonthKey] = useState(monthKey)
  if (monthKey !== prevMonthKey) {
    setPrevMonthKey(monthKey)
    setSelectedDay(isCurrentMonth ? today.getDate() : 1)
  }

  const dateObj = useMemo(
    () => new Date(selectedMonth.year, selectedMonth.month, selectedDay),
    [selectedMonth.year, selectedMonth.month, selectedDay]
  )
  const selectedDate = useMemo(() => {
    const y = dateObj.getFullYear()
    const m = String(dateObj.getMonth() + 1).padStart(2, '0')
    const d = String(dateObj.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }, [dateObj])

  const {
    dayTemplate,
    exercises,
    allDone,
    completedCount,
    totalCount,
    toggleComplete,
    updateNote,
    updateWeight,
    streak,
    weekStats,
    daysWithData,
    loading,
    hasTemplates,
    templates,
    addProgramExercise,
    updateProgramExercise,
    deleteProgramExercise,
    clearProgram,
    clearProgramForDay,
    resetDay,
  } = useWorkoutLogs(dateObj)
  const [programEditorOpen, setProgramEditorOpen] = useState(false)
  const [resettingDay, setResettingDay] = useState(false)

  const handleResetDay = async () => {
    if (!confirm("Reset today's checklist? This deletes today's tracked exercises (including completion status, weights, and notes) so the day auto-populates fresh from your program. Past days are untouched.")) return
    setResettingDay(true)
    try {
      await resetDay(selectedDate)
      toast.success('Day reset')
    } catch (err) {
      toast.error(err.message || 'Could not reset day')
    }
    setResettingDay(false)
  }

  const [expandedOrder, setExpandedOrder] = useState(null)
  const [showCelebration, setShowCelebration] = useState(false)
  const [sessionNote, setSessionNote] = useState('')

  // One-time celebration toast when the day ticks over to all-done.
  const prevAllDone = useMemo(() => allDone, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (allDone && !prevAllDone && totalCount > 0) {
      setShowCelebration(true)
    }
  }, [allDone, prevAllDone, totalCount])

  const todayStr = getToday()
  const isToday = selectedDate === todayStr

  if (loading) {
    return (
      <div className="page-container">
        <SkeletonLoader count={6} height="h-20" />
      </div>
    )
  }

  const weekdayLong = DOW_LABEL_LONG[dayTemplate?.day_of_week] || DOW_LABEL_LONG[isoDayOfWeek(dateObj)] || ''
  const when = isToday ? `Today · ${weekdayLong}` : formatLongDate(selectedDate)
  const next = exercises.find(e => !e.completed)

  // The Continue button opens the next exercise's row (where its weight
  // and note go) and brings it into view.
  const openExercise = ex => {
    setExpandedOrder(ex.exercise_order)
    requestAnimationFrame(() => {
      document.getElementById(`ex-${ex.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  return (
    <div className="page-container">
      {/* The month control sits under the title: beside it, the
          handwritten title and the pill don't both fit on a phone. */}
      <div>
        <AppHeader caption="Health" title="Training" />
        <div className="flex mt-4">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={goToPrev}
            onNext={goToNext}
            onToday={() => { goToCurrentMonth(); setSelectedDay(today.getDate()) }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <DayPicker
          year={selectedMonth.year}
          month={selectedMonth.month}
          selectedDay={selectedDay}
          onSelectDay={d => { if (d != null) setSelectedDay(d) }}
          daysWithData={daysWithData}
        />
        <JumpToTodayButton
          isCurrentMonth={isCurrentMonth}
          selectedDay={selectedDay}
          onJump={() => { goToCurrentMonth(); setSelectedDay(today.getDate()) }}
        />
      </div>

      {!hasTemplates ? (
        <ColorCard tone="paper" tilt={-0.6} className="text-center">
          <p className="nb-kicker text-muted">Training</p>
          <p className="nb-hand text-[34px] mt-1">Your program is empty</p>
          <p className="text-[15px] leading-relaxed text-muted mt-1 mb-5 max-w-[34ch] mx-auto">
            Build your routine from scratch: add exercises for each day you want to train, and leave the rest blank.
          </p>
          <Button size="md" onClick={() => setProgramEditorOpen(true)}>Edit program</Button>
        </ColorCard>
      ) : (
        <div className="flex flex-col gap-8 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-x-8">
          <div className="flex flex-col gap-8 min-w-0">
            {exercises.length === 0 ? (
              <ColorCard tone="sage" tilt={-1}>
                <p className="nb-kicker">{when}</p>
                <p className="text-[36px] font-black tracking-[-0.03em] leading-[1.05] mt-1.5">Rest day</p>
                <span className="nb-chip mt-3">Nothing on the plan for {DOW_LABEL_LONG[isoDayOfWeek(dateObj)] || 'this day'}</span>
              </ColorCard>
            ) : (
              <SessionCard
                when={when}
                title={dayTemplate?.day_label || weekdayLong || 'Workout'}
                exercises={exercises}
                completedCount={completedCount}
                totalCount={totalCount}
                next={next}
                onNext={() => next && openExercise(next)}
              />
            )}

            <section>
              <SectionHeader plain title="The plan" action={{ label: 'Edit program', onClick: () => setProgramEditorOpen(true) }} />
              {exercises.length === 0 ? (
                <p className="text-[15px] leading-relaxed text-muted pt-1">
                  No exercises scheduled for {DOW_LABEL_LONG[isoDayOfWeek(dateObj)] || 'this day'}. Tap <strong className="text-fg font-semibold">Edit program</strong> to add some, or leave it blank for a rest day.
                </p>
              ) : (
                <>
                  <Group>
                    {exercises.map(ex => (
                      <ExerciseRow
                        key={ex.id}
                        exercise={ex}
                        isNext={next?.id === ex.id}
                        isExpanded={expandedOrder === ex.exercise_order}
                        onExpand={() => setExpandedOrder(expandedOrder === ex.exercise_order ? null : ex.exercise_order)}
                        onToggle={async () => {
                          try { await toggleComplete(ex.exercise_order) }
                          catch (err) { console.error('toggleComplete error:', err); toast.error(err?.message || 'Could not save — try again') }
                        }}
                        onWeightChange={async v => {
                          try { await updateWeight(ex.exercise_order, v) }
                          catch (err) { console.error('updateWeight error:', err); toast.error(err?.message || 'Could not save weight') }
                        }}
                        onNoteChange={async v => {
                          try { await updateNote(ex.exercise_order, v) }
                          catch (err) { console.error('updateNote error:', err); toast.error(err?.message || 'Could not save note') }
                        }}
                      />
                    ))}
                  </Group>
                  <div className="flex justify-end mt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="!px-2 text-[14px]"
                      onClick={handleResetDay}
                      disabled={resettingDay || exercises.length === 0}
                      title="Reset today's checklist"
                    >
                      ↻ Reset day
                    </Button>
                  </div>
                </>
              )}
            </section>

            {exercises.length > 0 && allDone && (
              <DoneCard
                count={totalCount}
                note={sessionNote}
                onNoteChange={setSessionNote}
              />
            )}
          </div>

          <WeekStrip weekStats={weekStats} streak={streak} />
        </div>
      )}

      <WorkoutComplete
        open={showCelebration}
        onClose={() => setShowCelebration(false)}
        exercises={exercises}
        dayLabel={dayTemplate?.day_label}
        dateLabel={isToday ? "Today's" : `${DOW_LABEL_LONG[dayTemplate?.day_of_week] || 'That day'}'s`}
        streak={streak}
        weekStats={weekStats}
      />

      <ProgramEditor
        open={programEditorOpen}
        onClose={() => setProgramEditorOpen(false)}
        templates={templates}
        actions={{
          addProgramExercise,
          updateProgramExercise,
          deleteProgramExercise,
          clearProgram,
          clearProgramForDay,
        }}
      />
    </div>
  )
}

/* ─── Components ───────────────────────────────────────────────────────── */

// The day's session, taped in: sage is health. One bar per exercise, filled
// as each is ticked off, and the way to the next one.
function SessionCard({ when, title, exercises, completedCount, totalCount, next, onNext }) {
  const done = totalCount > 0 && completedCount === totalCount
  return (
    <ColorCard tone="sage" tilt={-1}>
      <p className="nb-kicker">{when}</p>
      <p className="text-[36px] font-black tracking-[-0.03em] leading-[1.05] mt-1.5 break-words">{title}</p>

      <div
        role="img"
        aria-label={`${completedCount} of ${totalCount} exercises done`}
        className="flex gap-1.5 mt-4"
      >
        {exercises.map(ex => (
          <i
            key={ex.id}
            className="h-2.5 flex-1 rounded-full"
            style={{ background: ex.completed ? 'var(--nb-on-sage)' : 'rgb(255 255 255 / 0.28)' }}
          />
        ))}
      </div>
      <p className="text-[14px] font-semibold mt-2 tabular-nums">
        {completedCount} of {totalCount} exercise{totalCount === 1 ? '' : 's'} done
      </p>

      {done ? (
        <span className="nb-chip mt-4">All done · session logged</span>
      ) : next && (
        <button
          type="button"
          onClick={onNext}
          className="mt-4 w-full min-h-[52px] px-4 rounded-[14px] flex items-center justify-center gap-2 text-[16px] font-extrabold"
          style={{ background: 'var(--nb-on-sage)', color: '#2c4628', boxShadow: '0 3px 0 rgb(0 0 0 / 0.14)' }}
        >
          <span className="truncate">{completedCount > 0 ? 'Continue' : 'Start'} · {next.exercise_name}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      )}
    </ColorCard>
  )
}

// A small sage tick on the corner of a finished set.
function ChipTick() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="absolute -top-2 -right-1.5 w-4 h-4">
      <path d="M2.5 8.5 L6.5 12.5 L14 2.5" fill="none" stroke="var(--wi-sage)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ExerciseRow({ exercise, isNext, isExpanded, onExpand, onToggle, onWeightChange, onNoteChange }) {
  const [weight, setWeight] = useState(exercise.weight_used || '')
  const [note, setNote] = useState(exercise.note || '')
  const uid = useId()

  // Keep local input state in sync if the row is changed elsewhere (e.g.
  // re-fetch after a server-side edit).
  useEffect(() => {
    setWeight(exercise.weight_used || '')
    setNote(exercise.note || '')
  }, [exercise.id, exercise.weight_used, exercise.note])

  const done = !!exercise.completed
  const { sets, chips, other } = setChips(exercise)

  return (
    <div id={`ex-${exercise.id}`} className="py-3 scroll-mt-24">
      <div className="flex items-start gap-2">
        {/* Hand-drawn box: ticks the whole exercise off. */}
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={done}
          aria-label={done ? 'Mark as not done' : 'Mark as done'}
          className="shrink-0 w-11 h-11 -ml-2 grid place-items-center"
        >
          <HandBox checked={done} color={done ? 'var(--wi-sage)' : 'var(--nb-pen)'} />
        </button>

        {/* Body — tap to open the weight and note. */}
        <button
          type="button"
          onClick={onExpand}
          aria-expanded={isExpanded}
          aria-label={`Expand details for ${exercise.exercise_name}`}
          className="min-w-0 flex-1 text-left pt-2.5"
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className={`min-w-0 text-[16px] font-semibold leading-snug ${done ? 'text-muted line-through decoration-pen/70' : 'text-fg'}`}>
              {exercise.exercise_name}
            </span>
            <span className="shrink-0 text-[13px] text-muted tabular-nums">
              {sets ? `${sets} set${sets === 1 ? '' : 's'}` : ''}
              {done && <>{sets ? ' · ' : ''}<span className="font-semibold text-sage">done</span></>}
              {!done && isNext && <>{sets ? ' · ' : ''}<span className="font-semibold text-accent">next</span></>}
            </span>
          </span>

          {chips.length > 0 && (
            <span className="flex flex-wrap gap-x-2 gap-y-2.5 mt-2.5">
              {chips.map((c, i) => (
                <span
                  key={i}
                  className={`relative inline-flex items-center h-8 px-2.5 rounded-[8px] border-[1.5px] text-[14px] font-bold tabular-nums whitespace-nowrap ${
                    done
                      ? 'border-sage bg-sage-soft text-fg'
                      : isNext
                        ? 'border-pen bg-card text-fg'
                        : 'border-pen-soft text-muted'
                  }`}
                >
                  {c}
                  {done && <ChipTick />}
                </span>
              ))}
            </span>
          )}

          {(other || (exercise.note && !isExpanded)) && (
            <span className="block mt-2 nb-hand text-[18px] font-semibold">
              {[other, !isExpanded ? exercise.note : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </button>
      </div>

      {/* Expanded panel */}
      {isExpanded && (
        <div className="mt-3 pl-11 flex flex-col gap-4 pb-1">
          {exercise.cue && (
            <div>
              <p className="wi-label">Form cue</p>
              <p className="nb-hand text-[20px] font-semibold mt-1">{exercise.cue}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${uid}-w`} className="wi-label">Weight</label>
              <input
                id={`${uid}-w`}
                type="text"
                value={weight}
                onChange={e => setWeight(e.target.value)}
                onBlur={() => weight !== (exercise.weight_used || '') && onWeightChange(weight)}
                placeholder="140 lbs / lvl 8"
                className={LINE_INPUT}
              />
            </div>
            <div>
              <label htmlFor={`${uid}-n`} className="wi-label">Quick note</label>
              <input
                id={`${uid}-n`}
                type="text"
                value={note}
                onChange={e => setNote(e.target.value)}
                onBlur={() => note !== (exercise.note || '') && onNoteChange(note)}
                placeholder="Felt strong"
                className={LINE_INPUT}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// One mark per day, M to S. Shape, not just colour, says what happened:
// a filled box with a tick (done), a half-filled box (some done), a pen
// circle (today, still to do), a dashed box with a cross (missed), a
// short dash (rest), an empty box (still to come).
const WEEK_STATUS_LABEL = { done: 'done', partial: 'partly done', today: 'today', missed: 'missed', rest: 'rest day', empty: 'to come' }

function DayMark({ status }) {
  const base = 'w-9 h-9 grid place-items-center'
  if (status === 'done') {
    return (
      <span className={`${base} rounded-[9px]`} style={{ background: 'var(--nb-sage)' }}>
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <path d="M5 13 L10 18 L20 5" fill="none" stroke="var(--nb-on-sage)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    )
  }
  if (status === 'partial') {
    return (
      <span
        className={`${base} rounded-[9px] border-[1.6px] border-sage`}
        style={{ background: 'linear-gradient(to top, var(--wi-sage-fill) 50%, transparent 50%)' }}
      />
    )
  }
  if (status === 'today') return <span className={`${base} rounded-full border-2 border-pen`} />
  if (status === 'missed') {
    return (
      <span className={`${base} rounded-[9px] border-[1.6px] border-dashed border-pen-soft text-muted-2`}>
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
          <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </span>
    )
  }
  if (status === 'rest') return <span className={base}><i className="block w-3.5 h-[2px] rounded-full bg-pen-soft" /></span>
  return <span className={`${base} rounded-[9px] border-[1.6px] border-pen-soft`} />
}

function WeekStrip({ weekStats, streak }) {
  return (
    <section>
      <SectionHeader plain title="This week" meta={`${streak}-day streak`} />
      <ul className="grid grid-cols-7 gap-1 mt-2" aria-label="This week's progress">
        {weekStats.days.map((d, idx) => (
          <li
            key={idx}
            aria-label={`${DOW_LABEL[d.dayOfWeek]} ${WEEK_STATUS_LABEL[d.status] || d.status}`}
            className="flex flex-col items-center gap-1.5"
          >
            <span aria-hidden="true" className={`text-[13px] font-bold ${d.isToday ? 'text-pen' : 'text-muted'}`}>
              {DOW_LETTER[d.dayOfWeek]}
            </span>
            <span aria-hidden="true"><DayMark status={d.status} /></span>
          </li>
        ))}
      </ul>
      <p className="text-[14px] text-muted mt-3 tabular-nums">
        {weekStats.completedCount} of {weekStats.days.length} days done this week
      </p>
    </section>
  )
}

function DoneCard({ count, note, onNoteChange }) {
  const id = useId()
  return (
    <ColorCard tone="paper" tilt={0.8} tapeX="24%" tapeTilt={4}>
      <p className="nb-hand text-[32px] text-sage">All done!</p>
      <p className="text-[14px] text-muted mt-1 tabular-nums">{count}/{count} complete · session logged</p>
      <label htmlFor={id} className="wi-label block mt-4">How did it feel? (optional)</label>
      <textarea
        id={id}
        value={note}
        onChange={e => onNoteChange(e.target.value)}
        rows={2}
        className={`${LINE_INPUT} resize-none`}
      />
    </ColorCard>
  )
}
