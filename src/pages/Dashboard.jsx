import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader, Button, ColorCard, DrawnLine, Group, PlanRow, SectionHeader, Skeleton, Sticky } from '../components/ui'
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
import { isDiscretionary } from '../lib/financeReconciliation'
import { openQuickAdd } from '../lib/quickAdd'
import { openProfile } from '../lib/profile'
import { savingsName, savingsPlan } from '../lib/vision'
import {
  PACE_LABEL, goalProgress, greeting, money, monthPace, spendCurve, upcomingBills,
} from '../lib/today'

// Today (redesign D × C: notebook words, printed numbers, colour cards).
// A handwritten greeting, the month's spending on a taped-in orange card,
// a sage card for training and a mustard one for savings, today's list on
// the ruled lines, and the bills on a sticky note.

function mealNow(date = new Date()) {
  const h = date.getHours()
  if (h < 11) return 'breakfast'
  if (h < 16) return 'lunch'
  return 'dinner'
}

// "Monday, 14 Dec": the handwritten line above the greeting.
function shortDate(d) {
  const weekday = d.toLocaleDateString('en-CA', { weekday: 'long' })
  const month = d.toLocaleDateString('en-CA', { month: 'short' }).replace('.', '')
  return `${weekday}, ${d.getDate()} ${month}`
}

// A plan day named after the weekday ("Monday") tells you nothing on a
// Monday, so those read as "Training"; real names ("Push day") stay.
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
function sessionLabel(label) {
  const l = (label || '').trim()
  return !l || WEEKDAYS.includes(l.toLowerCase()) ? 'Training' : l
}

function Amount({ value }) {
  // Cents step back.
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}<span className="text-[0.42em] tracking-normal opacity-85">.{cents}</span></>
}

function SpendCard({ pace, curve, onOpen, onSetup }) {
  if (!pace.ready) {
    return (
      <ColorCard tone="paper" tilt={-0.6} className="text-center">
        <p className="nb-kicker text-muted">Left to spend</p>
        <p className="nb-hand text-[34px] mt-1">Set up your budget</p>
        <p className="text-[15px] leading-relaxed text-muted mt-1 mb-5 max-w-[32ch] mx-auto">Add your income, bills and savings, and Vita shows what's left to spend each day.</p>
        <Button size="md" onClick={onSetup}>Set up budget</Button>
      </ColorCard>
    )
  }

  const over = pace.left < 0
  const status = PACE_LABEL[pace.status].replace(/^./, c => c.toUpperCase())
  const label = `${over ? 'Over budget by' : 'Left to spend'} ${formatCurrency(Math.abs(pace.left))}. ${status}. Spent ${Math.round(pace.spentRatio * 100)} percent of the month's spending money; pace is ${Math.round(pace.paceRatio * 100)} percent.`

  return (
    <ColorCard tone="orange" tilt={-1} as="button" onClick={onOpen} aria-label={label}>
      <p className="nb-kicker">{over ? 'Over by' : 'Left to spend'}</p>
      <p className="nb-figure text-[60px] mt-1.5"><Amount value={Math.abs(pace.left)} /></p>
      <span className="nb-chip mt-3">{over ? status : `${status} · ${money(Math.round(pace.perDay))} a day`}</span>
      {curve.length > 1 && (
        <div className="flex items-end gap-3 mt-3">
          <p className="nb-hand text-[18px] font-semibold flex-1 min-w-0" style={{ color: 'inherit' }}>you are here, the dashes are pace</p>
          <DrawnLine points={curve} color="var(--nb-on-orange)" width={170} height={84} className="shrink-0 w-[56%] max-w-[200px] h-auto" />
        </div>
      )}
    </ColorCard>
  )
}

function Tile({ tone, kicker, figure, small, sub, tilt, tapeX, onClick }) {
  return (
    <ColorCard tone={tone} tilt={tilt} tapeX={tapeX} tapeTilt={tilt * 3} as="button" onClick={onClick} className="!p-4">
      <p className="text-[12px] font-bold truncate">{kicker}</p>
      <p className="nb-figure text-[40px] mt-1.5">{figure}{small && <span className="text-[20px] tracking-normal">{small}</span>}</p>
      {sub && <p className="text-[13px] font-medium mt-1 truncate">{sub}</p>}
    </ColorCard>
  )
}

function BillsNote({ bills, setAside, onOpen }) {
  return (
    <Sticky as="button" onClick={onOpen} className="block ml-4 w-[min(270px,88%)]" aria-label={`Bills coming up: ${bills.map(b => `${b.name} ${money(b.amount)}`).join(', ')}`}>
      <p className="nb-hand text-[25px]" style={{ color: 'inherit' }}>Bills coming up</p>
      {bills.map(b => (
        <div key={b.id || b.name} className="flex items-baseline justify-between gap-3 mt-1.5">
          <span className="nb-hand text-[21px] font-semibold truncate" style={{ color: 'inherit' }}>{b.name}</span>
          <span className="shrink-0 text-[15px] font-bold tabular-nums">
            {money(b.amount)} · {b.due.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }).replace('.', '')}
          </span>
        </div>
      ))}
      {setAside && <p className="nb-hand text-[19px] mt-2" style={{ color: '#2f6b3b' }}>all set aside ✓</p>}
    </Sticky>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { username } = useAuth()
  const { hasFeature, loading: featuresLoading } = useFeatures()

  const { expenses, monthlyTotal, loading: expLoading } = useExpenses()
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
  const curve = useMemo(
    () => spendCurve(expenses.filter(isDiscretionary), discretionary, new Date()),
    [expenses, discretionary],
  )

  const training = showWorkout && hasTemplates
    ? { rest: totalCount === 0, done: totalCount > 0 && allDone, label: sessionLabel(dayTemplate?.day_label) }
    : null

  // The two colour tiles under the money card: training (or the body
  // goal on a rest day / without a plan) in sage, savings in mustard.
  const tiles = []
  const target = Number(bodyGoal?.data?.target_weight)
  if (training && !training.rest) {
    tiles.push({
      key: 'training', tone: 'sage', kicker: training.label || "Today's session",
      figure: String(completedCount), small: `/${totalCount}`, sub: training.done ? 'all done' : 'exercises done',
      onClick: () => navigate('/body/training'),
    })
  } else if (showGoals && latestWeight && isFinite(target)) {
    const p = goalProgress(weightLogs[0]?.weight, latestWeight.weight, target)
    if (p != null) {
      tiles.push({
        key: 'body', tone: 'sage', kicker: 'Body goal', figure: String(Math.round(p * 100)), small: '%',
        sub: `${Number(latestWeight.weight).toFixed(1)} → ${target} lb`, onClick: () => navigate('/body/progress'),
      })
    }
  }
  const fund = savingsPlan(financialGoal?.data, financialGoal?.target_date)
  if (fund) {
    const t = fund.target
    tiles.push({
      key: 'fund', tone: 'mustard', kicker: savingsName(financialGoal.data), figure: String(Math.round(fund.ratio * 100)), small: '%',
      sub: `${money(Math.round(fund.saved))} of ${t >= 1000 ? `$${Math.round(t / 1000)}k` : money(t)}`,
      onClick: () => navigate('/vision'),
    })
  }

  // Today's plan: each row opens its action and ticks itself off once the
  // data says it is done.
  const plan = []
  if (training && !training.rest) {
    plan.push({
      key: 'training',
      title: training.label === 'Training' ? "Today's session" : `${training.label} session`,
      detail: `${completedCount} of ${totalCount} exercises`,
      done: training.done, onClick: () => navigate('/body/training'),
    })
  }
  if (showFood) {
    const meal = mealNow(now)
    const logged = todayLogs.some(l => l.meal_type === meal)
    plan.push({
      key: 'food',
      title: `Log ${meal}`,
      detail: todayCalories > 0 ? `${todayCalories.toLocaleString()} kcal so far today` : 'Nothing logged yet today',
      done: logged, onClick: () => navigate('/body/food'),
    })
  }
  if (showGoals) {
    const loggedToday = latestWeight?.date === today
    plan.push({
      key: 'weight',
      title: 'Log your weight',
      detail: loggedToday ? 'Logged this morning' : latestWeight ? `Last ${Number(latestWeight.weight).toFixed(1)} lb` : 'Start your trend',
      value: loggedToday ? `${Number(latestWeight.weight).toFixed(1)} lb` : undefined,
      done: loggedToday, onClick: () => openQuickAdd('weight'),
    })
  }
  if (showMoney && unsorted > 0) {
    plan.push({
      key: 'sort',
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
        <AppHeader
          caption={shortDate(now)}
          title={name ? `${greeting(now).replace(/^Good (.)/, (_, c) => c.toUpperCase())},` : greeting(now)}
          warm={name || undefined}
          avatarInitial={name ? name.charAt(0) : undefined}
          onAvatar={openProfile}
        />
      </div>

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton height={200} radius={22} />
          <Skeleton height={140} radius={22} />
        </div>
      ) : (
        <>
          {(showMoney || tiles.length > 0) && (
            <div className="flex flex-col gap-4 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-5">
              {showMoney && (
                <SpendCard pace={pace} curve={curve} onOpen={() => navigate('/money/budget')} onSetup={() => navigate('/money/budget')} />
              )}
              {tiles.length > 0 && (
                <div className={`grid gap-3 md:grid-cols-1 md:gap-4 ${tiles.length > 1 ? 'grid-cols-2' : ''}`}>
                  {tiles.map((t, i) => <Tile key={t.key} {...t} tilt={i % 2 ? -1.4 : 1.2} tapeX={i % 2 ? '70%' : '30%'} />)}
                </div>
              )}
            </div>
          )}

          {plan.length > 0 && (
            <section>
              <SectionHeader plain title="Today" meta={`${doneCount} of ${plan.length} done`} />
              <Group>
                {plan.map(p => <PlanRow key={p.key} {...p} />)}
              </Group>
            </section>
          )}

          {showMoney && bills.length > 0 && (
            <BillsNote bills={bills.slice(0, 3)} setAside={pace.ready && pace.left >= 0} onOpen={() => navigate('/money/budget')} />
          )}

          {!showMoney && plan.length === 0 && (
            <p className="text-[17px] text-muted">Nothing is switched on for this account yet. Ask the admin to enable money or health features.</p>
          )}
        </>
      )}
    </div>
  )
}
