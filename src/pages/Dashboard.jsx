import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader, Button, Gauge, Group, PlanRow, SectionHeader, Skeleton } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useFeatures } from '../hooks/useFeatures'
import { useExpenses } from '../hooks/useExpenses'
import { useFoodLogs } from '../hooks/useFoodLogs'
import { useBudget } from '../hooks/useBudget'
import { useWorkoutLogs } from '../hooks/useWorkoutLogs'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { useGoals } from '../hooks/useGoals'
import { useUnsortedCount } from '../hooks/useWorkSort'
import { formatCurrency, getToday } from '../lib/helpers'
import { openQuickAdd } from '../lib/quickAdd'
import {
  PACE_LABEL, dateCaption, goalProgress, greeting, inDays, money, monthPace, todaySentence, upcomingBills,
} from '../lib/today'

// Today (Warm Instrument, redesign step 2).
// A plain sentence that answers "how am I doing", one raised panel with the
// month's spending gauge, then today's plan and what's coming up.

const DOT = { wealth: 'var(--wi-orange-fill)', health: 'var(--wi-sage-fill)', vision: 'var(--wi-mustard-fill)' }

function mealNow(date = new Date()) {
  const h = date.getHours()
  if (h < 11) return 'breakfast'
  if (h < 16) return 'lunch'
  return 'dinner'
}

function Amount({ value, className = '' }) {
  // Cents step back (spec page 5).
  const [whole, cents] = formatCurrency(value).split('.')
  return (
    <span className={`tabular-nums ${className}`}>
      {whole}<span className="text-[0.55em] text-muted">.{cents}</span>
    </span>
  )
}

function Stat({ value, label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex-1 min-w-0 flex flex-col items-center gap-1 py-2 active:bg-card-2/60">
      <span className="text-[19px] font-semibold text-fg tabular-nums leading-none tracking-[-0.01em]">{value}</span>
      <span className="text-[13px] text-muted truncate max-w-full">{label}</span>
    </button>
  )
}

const STATUS_CHIP = {
  under: 'bg-sage-soft text-sage',
  on: 'bg-sage-soft text-sage',
  ahead: 'bg-accent-soft text-accent',
  over: 'bg-danger-soft text-danger',
}

function SpendPanel({ pace, stats, onSetup }) {
  if (!pace.ready) {
    return (
      <section className="bg-card rounded-card shadow-panel px-6 py-7 text-center">
        <p className="wi-label">Left to spend</p>
        <p className="font-serif text-[24px] text-fg mt-2">Set up your budget</p>
        <p className="text-[15px] leading-relaxed text-muted mt-1.5 mb-5 max-w-[32ch] mx-auto">Add your income, bills and savings, and Vita shows what's left to spend each day.</p>
        <Button size="md" onClick={onSetup}>Set up budget</Button>
      </section>
    )
  }

  const tone = pace.status === 'over' ? 'danger' : 'accent'
  const label = `Left to spend ${formatCurrency(pace.left)}. Spent ${Math.round(pace.spentRatio * 100)} percent of the month's spending money; pace is ${Math.round(pace.paceRatio * 100)} percent.`

  return (
    <section className="bg-card rounded-card shadow-panel overflow-hidden">
      <div className="px-6 pt-6 pb-5">
        <Gauge value={pace.spentRatio} marker={pace.paceRatio} tone={tone} label={label} className="max-w-[248px] mx-auto">
          <p className="wi-label">{pace.left < 0 ? 'Over by' : 'Left to spend'}</p>
          <p className={`font-serif text-[40px] leading-none tracking-[-0.02em] mt-1 ${pace.left < 0 ? 'text-danger' : 'text-fg'}`}>
            <Amount value={Math.abs(pace.left)} />
          </p>
        </Gauge>
        <div className="flex items-center justify-center gap-2 mt-4 text-[14px]">
          <span className={`px-2.5 py-1 rounded-full font-medium ${STATUS_CHIP[pace.status]}`}>
            {PACE_LABEL[pace.status].replace(/^./, c => c.toUpperCase())}
          </span>
          <span className="text-muted">Day {pace.day} of {pace.daysInMonth}</span>
        </div>
      </div>
      {stats.length > 0 && (
        <div className="flex border-t border-divider divide-x divide-divider">
          {stats.map(s => <Stat key={s.label} {...s} />)}
        </div>
      )}
    </section>
  )
}

function BillRow({ bill, onClick }) {
  const month = bill.due.toLocaleDateString('en-CA', { month: 'short' })
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[64px] flex items-center gap-3.5 pl-4 pr-4 py-3 text-left active:bg-card-2/70">
      <span className="w-11 h-11 shrink-0 rounded-[12px] bg-card-2 flex flex-col items-center justify-center leading-none" aria-hidden="true">
        <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-accent">{month}</span>
        <span className="text-[17px] font-semibold text-fg tabular-nums mt-0.5">{bill.due.getDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium text-fg truncate">{bill.name}</span>
        <span className="block text-[14px] text-muted mt-0.5">{inDays(bill.days).replace(/^./, c => c.toUpperCase())}</span>
      </span>
      <span className="shrink-0 text-[16px] font-semibold text-fg tabular-nums">{money(bill.amount)}</span>
    </button>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { username } = useAuth()
  const { hasFeature, loading: featuresLoading } = useFeatures()

  const { todayTotal, monthlyTotal, loading: expLoading } = useExpenses()
  const { todayLogs, todayCalories, loading: foodLoading } = useFoodLogs()
  const { discretionary, recurring, loading: budgetLoading } = useBudget()
  const { dayTemplate, allDone, completedCount, totalCount, hasTemplates, loading: workoutLoading } = useWorkoutLogs()
  const { logs: weightLogs, latest: latestWeight, loading: weightLoading } = useWeightLogs()
  const { bodyGoal, financialGoal, loading: goalsLoading } = useGoals()
  const unsorted = useUnsortedCount()

  const showMoney = hasFeature('finance') || hasFeature('budget')
  const showFood = hasFeature('food')
  const showWorkout = hasFeature('workout')
  const showGoals = hasFeature('goals')

  const now = new Date()
  const today = getToday()
  const pace = monthPace({ discretionary, spent: monthlyTotal, today: now })
  const bills = useMemo(() => upcomingBills(recurring, new Date(), 21), [recurring])

  const training = showWorkout && hasTemplates
    ? { rest: totalCount === 0, done: totalCount > 0 && allDone, label: dayTemplate?.day_label }
    : null

  const sentence = todaySentence({
    pace: showMoney ? pace : null,
    spentToday: todayTotal,
    nextBill: showMoney ? bills[0] : null,
    training,
  })

  // The three figures under the gauge, each a way into its own screen.
  const stats = []
  if (pace.ready) {
    stats.push({ value: money(Math.round(pace.perDay)), label: 'per day', dot: DOT.wealth, onClick: () => navigate('/money/budget') })
  }
  const target = Number(bodyGoal?.data?.target_weight)
  if (showGoals && latestWeight && isFinite(target)) {
    const start = weightLogs[0]?.weight
    const p = goalProgress(start, latestWeight.weight, target)
    if (p != null) stats.push({ value: `${Math.round(p * 100)}%`, label: 'to body goal', dot: DOT.health, onClick: () => navigate('/body/progress') })
  }
  const fundTarget = Number(financialGoal?.data?.savings_target)
  if (fundTarget > 0) {
    const saved = Number(financialGoal?.data?.saved_so_far) || 0
    stats.push({ value: `${Math.round(Math.min(1, saved / fundTarget) * 100)}%`, label: 'fund saved', dot: DOT.vision, onClick: () => navigate('/money/budget') })
  }

  // Today's plan: each row opens its action and ticks itself off once the
  // data says it is done.
  const plan = []
  if (training && !training.rest) {
    plan.push({
      key: 'training', dot: DOT.health,
      title: dayTemplate?.day_label ? `${dayTemplate.day_label} session` : "Today's session",
      detail: `${completedCount} of ${totalCount} exercises`,
      done: training.done, onClick: () => navigate('/body/training'),
    })
  }
  if (showFood) {
    const meal = mealNow(now)
    const logged = todayLogs.some(l => l.meal_type === meal)
    plan.push({
      key: 'food', dot: DOT.health,
      title: `Log ${meal}`,
      detail: todayCalories > 0 ? `${todayCalories.toLocaleString()} kcal so far today` : 'Nothing logged yet today',
      done: logged, onClick: () => navigate('/body/food'),
    })
  }
  if (showGoals) {
    const loggedToday = latestWeight?.date === today
    plan.push({
      key: 'weight', dot: DOT.health,
      title: 'Log your weight',
      detail: latestWeight ? `Last ${Number(latestWeight.weight).toFixed(1)} lb` : 'Start your trend',
      done: loggedToday, onClick: () => openQuickAdd('weight'),
    })
  }
  if (showMoney && unsorted > 0) {
    plan.push({
      key: 'sort', dot: DOT.wealth,
      title: `Sort ${unsorted} charge${unsorted === 1 ? '' : 's'}`,
      detail: 'Personal or work',
      done: false, onClick: () => navigate('/money/sort'),
    })
  }
  const doneCount = plan.filter(p => p.done).length
  // Unfinished items first, so what still needs doing is never at the bottom.
  plan.sort((a, b) => Number(a.done) - Number(b.done))

  const loading = featuresLoading || expLoading || foodLoading || budgetLoading || workoutLoading || weightLoading || goalsLoading
  const name = username ? username.charAt(0).toUpperCase() + username.slice(1) : null

  return (
    <div className="page-container">
      <div>
        <AppHeader caption={dateCaption(now)} title={name ? `${greeting(now)},` : greeting(now)} warm={name || undefined} />
        {!loading && sentence && <p className="text-[16px] leading-[1.55] text-fg-2 mt-3 max-w-[40ch]">{sentence}</p>}
      </div>

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton height={320} radius={24} />
          <Skeleton height={200} radius={20} />
        </div>
      ) : (
        <>
          {showMoney && <SpendPanel pace={pace} stats={stats} onSetup={() => navigate('/money/budget')} />}

          {plan.length > 0 && (
            <section>
              <SectionHeader plain title="Today's plan" meta={`${doneCount} of ${plan.length} done`} />
              <Group inset={40}>
                {plan.map(p => <PlanRow key={p.key} {...p} />)}
              </Group>
            </section>
          )}

          {showMoney && bills.length > 0 && (
            <section>
              <SectionHeader plain title="Coming up" meta={pace.ready && pace.left >= 0 ? 'All set aside' : undefined} />
              <Group inset={74}>
                {bills.slice(0, 3).map(b => <BillRow key={b.id || b.name} bill={b} onClick={() => navigate('/money/budget')} />)}
              </Group>
            </section>
          )}

          {!showMoney && plan.length === 0 && (
            <p className="text-[17px] text-muted">Nothing is switched on for this account yet. Ask the admin to enable money or health features.</p>
          )}
        </>
      )}
    </div>
  )
}
