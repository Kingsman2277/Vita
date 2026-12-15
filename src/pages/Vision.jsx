import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, ColorCard, Group, HandBox, MarkerBar, SectionHeader, SegmentedControl, Skeleton } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useFeatures } from '../hooks/useFeatures'
import { useGoals } from '../hooks/useGoals'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { useFoodLogs } from '../hooks/useFoodLogs'
import { formatCurrency } from '../lib/helpers'
import { paceNote } from '../lib/bodyAnalysis'
import { openProfile } from '../lib/profile'
import { countdown, isoWeek, monthYear, runningStreak, savingsName, savingsPlan, sinceWords } from '../lib/vision'

// Vision (redesign step 5): where all of this is heading. The long goals,
// each taped in on its own colour card: savings in mustard, the body goal
// in sage (with the same 4-week rate and date as Health → Progress), your
// own goals on plain paper, then the streaks that get you there.

const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

const money = (n) => formatCurrency(n).replace(/\.00$/, '')

/** A jar on the savings card, filled to how far along you are. */
function Jar({ ratio }) {
  const h = 46 * Math.max(0, Math.min(1, ratio))
  return (
    <svg viewBox="0 0 48 64" className="w-[52px] h-[70px] shrink-0" aria-hidden="true">
      <defs>
        <clipPath id="vision-jar"><path d="M8 16 h32 a4 4 0 0 1 4 4 v36 a6 6 0 0 1 -6 6 h-28 a6 6 0 0 1 -6 -6 v-36 a4 4 0 0 1 4 -4z" /></clipPath>
      </defs>
      <rect x="0" y={62 - h} width="48" height={h} fill="currentColor" opacity="0.72" clipPath="url(#vision-jar)" />
      <path d="M8 16 h32 a4 4 0 0 1 4 4 v36 a6 6 0 0 1 -6 6 h-28 a6 6 0 0 1 -6 -6 v-36 a4 4 0 0 1 4 -4z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      <rect x="11" y="5" width="26" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  )
}

function SavingsCard({ goal, onOpen }) {
  const plan = savingsPlan(goal.data, goal.target_date)
  let note
  if (plan.reached) note = 'you made it, nice work'
  else if (plan.perMonth != null && plan.by) note = `${money(Math.ceil(plan.perMonth))} a month gets you there around ${monthYear(plan.by)}`
  else if (plan.perMonth != null) note = `${money(Math.ceil(plan.perMonth))} a month gets you there`
  else note = 'set a date to see what a month it takes'

  return (
    <ColorCard tone="mustard" tilt={0.8} tapeX="30%" as="button" onClick={onOpen}
      aria-label={`${savingsName(goal.data)}: ${Math.round(plan.ratio * 100)} percent, ${money(plan.saved)} of ${money(plan.target)}. ${note}.`}>
      <span className="flex items-start justify-between gap-4">
        <span className="min-w-0">
          <span className="block nb-kicker truncate">{savingsName(goal.data)}</span>
          <span className="block nb-figure text-[60px] mt-1">{Math.round(plan.ratio * 100)}<span className="text-[26px] tracking-normal">%</span></span>
          <span className="block text-[15px] font-bold mt-0.5 tabular-nums">{money(plan.saved)} of {money(plan.target)}</span>
        </span>
        <Jar ratio={plan.ratio} />
      </span>
      <span className="block nb-hand text-[22px] font-semibold mt-2 leading-snug" style={{ color: 'inherit' }}>{note}</span>
    </ColorCard>
  )
}

function BodyCard({ target, targetDate, current, pace, onOpen }) {
  const toGo = current != null ? Math.abs(current - target) : null
  const slope = pace?.slopePerDay
  const perWeek = slope != null ? Math.abs(slope * 7) : null
  const rate = perWeek == null
    ? 'Log a few more weigh-ins to see your rate'
    : perWeek < 0.05
      ? 'Holding steady · last 4 weeks'
      : `About ${perWeek.toFixed(1)} lb a week · last 4 weeks`
  const note = paceNote(pace, target, targetDate)?.text

  return (
    <ColorCard tone="sage" tilt={-0.9} tapeX="68%" tapeTilt={3} as="button" onClick={onOpen}
      aria-label={`Body goal: reach ${target} pounds. ${toGo != null ? `${toGo.toFixed(1)} to go.` : ''} ${rate}. ${note || ''}`}>
      <span className="block nb-kicker">{pace?.reached ? `Reached ${target} lb` : `Reach ${target} lb`}</span>
      {pace?.reached || toGo == null ? (
        <span className="block nb-figure text-[60px] mt-1 tabular-nums">
          {current != null ? current.toFixed(1) : '—'}<span className="text-[24px] tracking-normal ml-1">lb</span>
        </span>
      ) : (
        <span className="block nb-figure text-[60px] mt-1 tabular-nums">
          {toGo.toFixed(1)}<span className="text-[24px] tracking-normal ml-1.5">lb to go</span>
        </span>
      )}
      <span className="block text-[15px] font-semibold mt-0.5">{rate}</span>
      {note && <span className="block nb-hand text-[22px] font-semibold mt-2" style={{ color: 'inherit' }}>{note}</span>}
    </ColorCard>
  )
}

/** A card for a goal that isn't set yet: plain paper, an invitation. */
function SetUpCard({ kicker, line, onOpen, tilt }) {
  return (
    <ColorCard tone="paper" tilt={tilt} tape={false} as="button" onClick={onOpen}>
      <span className="block nb-kicker text-muted">{kicker}</span>
      <span className="block nb-hand text-[26px] mt-1">{line}</span>
    </ColorCard>
  )
}

function OwnGoalCard({ goal, index, onEdit, onToggle }) {
  const d = goal.data || {}
  const tilt = index % 2 ? 0.7 : -0.6
  const when = goal.target_date ? countdown(goal.target_date) : null

  if (d.kind === 'save') {
    const plan = savingsPlan({ savings_target: d.amount, saved_so_far: d.saved }, goal.target_date)
    if (plan) {
      return (
        <ColorCard tone="paper" tilt={tilt} tapeX={index % 2 ? '70%' : '28%'} as="button" onClick={onEdit}>
          <span className="flex items-baseline justify-between gap-3">
            <span className="nb-hand text-[30px] leading-tight min-w-0 truncate">{d.name}</span>
            {when && <span className="shrink-0 text-[13px] text-muted">{when}</span>}
          </span>
          <span className="block nb-figure text-[34px] mt-1 tabular-nums">{money(plan.saved)} <span className="text-[16px] tracking-normal text-muted">of {money(plan.target)}</span></span>
          <MarkerBar value={plan.ratio} tone="mustard" height={12} className="mt-2" />
          {!plan.reached && plan.perMonth != null && (
            <span className="block nb-hand text-[20px] mt-2 text-pen-2">{money(Math.ceil(plan.perMonth))} a month gets you there</span>
          )}
          {plan.reached && <span className="block nb-hand text-[20px] mt-2 text-sage">all saved ✓</span>}
        </ColorCard>
      )
    }
  }

  return (
    <ColorCard tone="paper" tilt={tilt} tapeX={index % 2 ? '70%' : '28%'}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onToggle} className="shrink-0 w-11 h-11 -m-1.5 grid place-items-center" aria-pressed={!!d.done} aria-label={d.done ? `Mark ${d.name} not done` : `Mark ${d.name} done`}>
          <HandBox checked={!!d.done} size={28} />
        </button>
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left">
          <span className={`block nb-hand text-[30px] leading-tight truncate ${d.done ? 'line-through decoration-2 opacity-60' : ''}`}>{d.name}</span>
          {(when || d.done) && <span className="block text-[13px] text-muted mt-0.5">{d.done ? 'done ✓' : when}</span>}
        </button>
      </div>
    </ColorCard>
  )
}

const EMPTY_FORM = { id: null, name: '', kind: 'do', amount: '', saved: '', date: '' }

function GoalSheet({ open, form, setForm, saving, onSave, onDelete, onClose }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={form.id ? 'Edit goal' : 'Add a goal'}>
      <form onSubmit={e => { e.preventDefault(); onSave() }}>
        <label className="block mb-4">
          <span className="wi-label block mb-1">The goal</span>
          <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            className={LINE_INPUT} placeholder="a trip? a car? a first 5k?" maxLength={48} required />
        </label>
        <SegmentedControl
          className="mb-4"
          value={form.kind}
          onChange={kind => setForm(f => ({ ...f, kind }))}
          options={[{ value: 'do', label: 'Do it' }, { value: 'save', label: 'Save for it' }]}
        />
        {form.kind === 'save' && (
          <div className="grid grid-cols-2 gap-4">
            <label className="block mb-4">
              <span className="wi-label block mb-1">It costs</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} className={LINE_INPUT} placeholder="3000" />
            </label>
            <label className="block mb-4">
              <span className="wi-label block mb-1">Saved so far</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={form.saved}
                onChange={e => setForm(f => ({ ...f, saved: e.target.value }))} className={LINE_INPUT} placeholder="0" />
            </label>
          </div>
        )}
        <label className="block mb-5">
          <span className="wi-label block mb-1">By when (optional)</span>
          <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className={LINE_INPUT} />
        </label>
        <Button full type="submit" disabled={saving || !form.name.trim()}>
          {saving ? 'Saving…' : form.id ? 'Save goal' : 'Add goal'}
        </Button>
        {form.id && (
          <button type="button" onClick={onDelete} disabled={saving} className="w-full min-h-11 mt-2 text-[15px] font-bold text-danger disabled:opacity-50">
            Remove this goal
          </button>
        )}
      </form>
    </BottomSheet>
  )
}

function StreakRow({ title, streak, unit }) {
  const live = streak.days > 0
  return (
    <div className="flex items-center gap-3 py-3">
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${live ? 'bg-sage' : 'bg-divider'}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        <span className="block text-[13px] text-muted mt-0.5">
          {live ? `${sinceWords(streak.since)}${streak.loggedToday ? '' : ' · not yet today'}` : `start one today`}
        </span>
      </span>
      <span className="shrink-0 text-[17px] font-bold tabular-nums">{streak.days} {unit}{streak.days === 1 ? '' : 's'}</span>
    </div>
  )
}

export default function Vision() {
  const navigate = useNavigate()
  const { username } = useAuth()
  const { hasFeature, loading: featuresLoading } = useFeatures()
  const { bodyGoal, financialGoal, customGoals, addGoal, updateGoal, deleteGoal, loading: goalsLoading } = useGoals()
  const { logs: weightLogs, latest, computePace, loading: weightLoading } = useWeightLogs()
  const { logs: foodLogs, loading: foodLoading } = useFoodLogs()
  const [sheet, setSheet] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const showMoney = hasFeature('finance') || hasFeature('budget')
  const showBody = hasFeature('goals')
  const showFood = hasFeature('food')

  const targetWeight = Number(bodyGoal?.data?.target_weight) || null
  const targetDate = bodyGoal?.target_date || null
  const pace = useMemo(
    () => (targetWeight ? computePace({ target_weight: targetWeight, target_date: targetDate }) : null),
    [computePace, targetWeight, targetDate],
  )
  const current = latest?.weight != null ? Number(latest.weight) : null
  const hasSavings = !!savingsPlan(financialGoal?.data, financialGoal?.target_date)

  const weighStreak = useMemo(() => runningStreak(weightLogs.map(l => l.date)), [weightLogs])
  const foodStreak = useMemo(() => runningStreak(foodLogs.map(l => new Date(l.logged_at))), [foodLogs])

  const now = new Date()
  const { year, week } = isoWeek(now)
  const loading = featuresLoading || goalsLoading || weightLoading || foodLoading

  const openNew = () => { setForm(EMPTY_FORM); setSheet(true) }
  const openEdit = (g) => {
    const d = g.data || {}
    setForm({
      id: g.id, name: d.name || '', kind: d.kind === 'save' ? 'save' : 'do',
      amount: d.amount != null ? String(d.amount) : '', saved: d.saved != null ? String(d.saved) : '',
      date: g.target_date || '', done: !!d.done,
    })
    setSheet(true)
  }

  const save = async () => {
    const name = form.name.trim()
    if (!name) return
    const data = { name, kind: form.kind }
    if (form.kind === 'save') {
      const amount = Number(form.amount)
      if (!form.amount || !(amount > 0)) return toast.error('Enter what it costs')
      data.amount = amount
      data.saved = Math.max(0, Number(form.saved) || 0)
    } else if (form.done) {
      data.done = true
    }
    setSaving(true)
    try {
      if (form.id) await updateGoal(form.id, { data, target_date: form.date })
      else await addGoal({ data, target_date: form.date })
      toast.success(form.id ? 'Goal saved' : 'Goal added')
      setSheet(false)
    } catch (err) {
      toast.error(err?.message || 'Could not save the goal')
    }
    setSaving(false)
  }

  const remove = async () => {
    setSaving(true)
    try {
      await deleteGoal(form.id)
      toast.success('Goal removed')
      setSheet(false)
    } catch (err) {
      toast.error(err?.message || 'Could not remove the goal')
    }
    setSaving(false)
  }

  const toggleDone = async (g) => {
    try {
      await updateGoal(g.id, { data: { ...g.data, done: !g.data?.done }, target_date: g.target_date })
    } catch (err) {
      toast.error(err?.message || 'Could not update the goal')
    }
  }

  const cards = []
  if (showMoney) {
    cards.push(hasSavings
      ? <SavingsCard key="save" goal={financialGoal} onOpen={() => navigate('/money/budget')} />
      : <SetUpCard key="save" kicker="Savings" line="set a savings goal and watch the jar fill" tilt={0.6} onOpen={() => navigate('/money/budget')} />)
  }
  if (showBody) {
    cards.push(targetWeight
      ? <BodyCard key="body" target={targetWeight} targetDate={targetDate} current={current} pace={pace} onOpen={() => navigate('/body/progress')} />
      : <SetUpCard key="body" kicker="Body" line="pick a weight to aim for" tilt={-0.6} onOpen={() => navigate('/body/progress')} />)
  }

  const streaks = []
  if (showBody) streaks.push(<StreakRow key="weigh" title="Weighed in" streak={weighStreak} unit="day" />)
  if (showFood) streaks.push(<StreakRow key="food" title="Logged food" streak={foodStreak} unit="day" />)

  return (
    <div className="page-container">
      <div>
        <AppHeader
          caption={`${year} · week ${week}`}
          title="Vision"
          avatarInitial={username ? username.charAt(0) : undefined}
          onAvatar={openProfile}
        />
        <p className="text-[15px] text-muted mt-2">Where all of this is heading</p>
      </div>

      {loading ? (
        <div className="flex flex-col gap-4">
          <Skeleton height={170} radius={22} />
          <Skeleton height={150} radius={22} />
        </div>
      ) : (
        <>
          {cards.length > 0 && (
            <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start">{cards}</div>
          )}

          {customGoals.length > 0 && (
            <section>
              <SectionHeader plain title="Your goals" meta={`${customGoals.filter(g => g.data?.done).length} of ${customGoals.length} done`} />
              <div className="flex flex-col gap-4 mt-2 md:grid md:grid-cols-2 md:items-start">
                {customGoals.map((g, i) => (
                  <OwnGoalCard key={g.id} goal={g} index={i} onEdit={() => openEdit(g)} onToggle={() => toggleDone(g)} />
                ))}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={openNew}
            className="w-full rounded-[18px] border-2 border-dashed border-pen px-5 py-5 text-center text-pen hover:bg-[var(--nb-highlight)]/30 active:translate-y-[1px]"
          >
            <span className="block nb-hand text-[30px] leading-none">+ add a goal</span>
            <span className="block nb-hand text-[19px] text-pen-2 mt-1">a trip? a car? a first 5k?</span>
          </button>

          {streaks.length > 0 && (
            <section>
              <SectionHeader plain title="Streaks" />
              <Group>{streaks}</Group>
            </section>
          )}
        </>
      )}

      <GoalSheet open={sheet} form={form} setForm={setForm} saving={saving} onSave={save} onDelete={remove} onClose={() => setSheet(false)} />
    </div>
  )
}
