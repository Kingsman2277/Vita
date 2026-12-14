import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader, ColorCard, Group, MarkerBar, MonthPill, SectionHeader } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import BodyGoalProgressCard from '../components/BodyGoalProgressCard'
import { useExpenses } from '../hooks/useExpenses'
import { useFoodLogs } from '../hooks/useFoodLogs'
import { useGoals } from '../hooks/useGoals'
import { useBudget } from '../hooks/useBudget'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { useWorkoutLogs } from '../hooks/useWorkoutLogs'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { filterByMonth } from '../lib/dateFilters'
import { exportExpensesCSV, exportFoodLogsCSV } from '../lib/csvExport'
import { formatCurrency, getCategoryEmoji, EXPENSE_CATEGORIES } from '../lib/helpers'

export default function Summary() {
  const navigate = useNavigate()
  const { expenses, loading: expLoading } = useExpenses()
  const { logs, loading: foodLoading } = useFoodLogs()
  const { bodyGoal, financialGoal, loading: goalLoading } = useGoals()
  const { discretionary, loading: budgetLoading } = useBudget()
  const { logs: weightLogs, loading: weightLoading } = useWeightLogs()
  const { streak: workoutStreak, monthStats: workoutMonthStats, loading: workoutLoading } = useWorkoutLogs()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const loading = expLoading || foodLoading || goalLoading || budgetLoading || weightLoading || workoutLoading

  const monthExpenses = useMemo(
    () => filterByMonth(expenses, selectedMonth.year, selectedMonth.month, 'date'),
    [expenses, selectedMonth.year, selectedMonth.month]
  )
  const monthLogs = useMemo(
    () => filterByMonth(logs, selectedMonth.year, selectedMonth.month, 'logged_at'),
    [logs, selectedMonth.year, selectedMonth.month]
  )
  const stats = useMemo(() => {
    const monthTotal = monthExpenses
      .filter(e => !e.is_recurring)
      .reduce((sum, e) => sum + Number(e.amount), 0)
    const daysWithLogs = new Set(monthLogs.map(l => new Date(l.logged_at).toDateString())).size
    const totalCalories = monthLogs.reduce((sum, l) => sum + Number(l.calories || 0), 0)
    const avgCalories = daysWithLogs > 0 ? Math.round(totalCalories / daysWithLogs) : 0
    return { monthTotal, daysWithLogs, totalCalories, avgCalories }
  }, [monthExpenses, monthLogs])
  const { monthTotal, daysWithLogs, avgCalories } = stats

  // Trend: this week vs last week avg daily calories (based on logged days, not elapsed days).
  const calorieTrend = useMemo(() => computeCalorieTrend(logs), [logs])

  const bodyData = bodyGoal?.data
  const finData = financialGoal?.data
  const hasBodyCard = !!bodyData || weightLogs.length > 0

  // Is the user over their monthly discretionary budget?
  const overBudget = discretionary > 0 && monthTotal > discretionary
  const pctOfBudget = discretionary > 0 ? (monthTotal / discretionary) * 100 : 0

  if (loading) return <div className="page-container"><SkeletonLoader count={5} height="h-36" /></div>

  const finMonthly = finData ? finData.savings_target / finData.timeline_months : 0

  return (
    <div className="page-container">
      <div>
        <AppHeader caption="Wealth" title="Insights" />
        <div className="mt-4 flex">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={goToPrev}
            onNext={goToNext}
            onToday={goToCurrentMonth}
          />
        </div>
      </div>

      {/* The month's spending on the orange card (money going out), with
          calories in sage and the savings goal in mustard beside it. */}
      <div className="flex flex-col gap-4 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-5">
        <ColorCard tone="orange" tilt={-1}>
          <p className="nb-kicker">{isCurrentMonth ? 'Spent this month' : `Spent in ${label}`}</p>
          <p className="nb-figure text-[56px] mt-1.5"><Amount value={monthTotal} /></p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {discretionary > 0 && (
              <span className="nb-chip">
                {overBudget
                  ? `Over by ${formatCurrency(monthTotal - discretionary)} · budget ${formatCurrency(discretionary)}`
                  : `${pctOfBudget.toFixed(0)}% of ${formatCurrency(discretionary)} to spend`}
              </span>
            )}
            <span className="text-[14px] font-semibold opacity-90">
              {monthExpenses.length} transaction{monthExpenses.length !== 1 ? 's' : ''}
            </span>
          </div>
          {overBudget && (
            <p className="nb-hand text-[21px] mt-3" style={{ color: 'inherit' }}>past the line this month, ease off a little</p>
          )}
        </ColorCard>

        <div className={`grid gap-3 md:grid-cols-1 md:gap-4 ${finData ? 'grid-cols-2' : ''}`}>
          <ColorCard tone="sage" tilt={1.2} tapeX="30%" tapeTilt={3.6} className="!p-4">
            <p className="text-[12px] font-bold truncate">Avg daily calories</p>
            <p className="nb-figure text-[32px] mt-1.5">{avgCalories.toLocaleString()}</p>
            <p className="text-[13px] font-medium mt-1 truncate">
              {daysWithLogs} day{daysWithLogs !== 1 ? 's' : ''} logged
            </p>
            {calorieTrend && (
              <p className="text-[12px] font-bold mt-2 leading-snug opacity-90">
                {calorieTrend.arrow} {Math.abs(calorieTrend.delta).toLocaleString()} cal/day vs last week
              </p>
            )}
          </ColorCard>

          {finData && (
            <ColorCard tone="mustard" tilt={-1.4} tapeX="70%" tapeTilt={-4.2} className="!p-4">
              <p className="text-[12px] font-bold truncate">Financial goal</p>
              <p className="nb-figure text-[32px] mt-1.5">
                {wholeDollars(finMonthly)}<span className="text-[16px] tracking-normal">/mo</span>
              </p>
              <p className="text-[13px] font-medium mt-1">
                to save {wholeDollars(finData.savings_target)} in {finData.timeline_months} month{finData.timeline_months !== 1 ? 's' : ''}
              </p>
            </ColorCard>
          )}
        </div>
      </div>

      {/* Same predicate as monthTotal above — including reimbursable
          rows here made the percentages add up to 158%. */}
      <CategoryBreakdown expenses={monthExpenses.filter(e => !e.is_recurring)} total={monthTotal} />

      {/* Workout */}
      <WorkoutSummaryCard
        streak={workoutStreak}
        monthStats={workoutMonthStats(selectedMonth.year, selectedMonth.month)}
        onOpen={() => navigate('/workout')}
      />

      {/* Goals — the savings goal sits on the mustard tile above. */}
      {hasBodyCard && (
        <section>
          <SectionHeader plain title="Goals" />
          <div className="mt-2">
            <BodyGoalProgressCard anchorMonth={selectedMonth} />
          </div>
        </section>
      )}

      {!bodyData && !finData && (
        <div className="rounded-[18px] border-[1.6px] border-dashed border-pen-soft px-5 py-6 text-center">
          <p className="nb-hand text-[28px]">No goals set yet</p>
          <p className="text-[15px] text-muted mt-1">Set body and financial goals to track your progress here</p>
        </div>
      )}

      {/* Export section */}
      {(monthExpenses.length > 0 || monthLogs.length > 0) && (
        <section>
          <SectionHeader title="Export data" meta={`${label} · CSV`} />
          <Group>
            {monthExpenses.length > 0 && (
              <ExportRow
                key="expenses"
                title="Export expenses"
                count={monthExpenses.length}
                noun="expense"
                onClick={() => exportExpensesCSV(monthExpenses, label)}
              />
            )}
            {monthLogs.length > 0 && (
              <ExportRow
                key="food"
                title="Export food log"
                count={monthLogs.length}
                noun="meal"
                onClick={() => exportFoodLogsCSV(monthLogs, label)}
              />
            )}
          </Group>
        </section>
      )}
    </div>
  )
}

// "$2,556.13": the cents step back on the big figure.
function Amount({ value }) {
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}{cents != null && <span className="text-[0.42em] tracking-normal opacity-85">.{cents}</span>}</>
}

// "$1,250" for goal figures: the cents add nothing to a monthly target.
function wholeDollars(value) {
  return formatCurrency(value).replace(/\.00$/, '')
}

// One CSV download on the ruled lines.
function ExportRow({ title, count, noun, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title} (${count}) as CSV`}
      className="w-full min-h-[56px] flex items-center gap-3 py-3 text-left active:bg-card-2/60"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium text-fg truncate">{title}</span>
        <span className="block mt-0.5 text-[14px] text-muted tabular-nums">{count} {noun}{count !== 1 ? 's' : ''}</span>
      </span>
      <span className="shrink-0 inline-flex items-center gap-1.5 text-[15px] font-bold text-pen">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4v12M6 11l6 6 6-6M5 20h14" />
        </svg>
        CSV
      </span>
    </button>
  )
}

/* ─── Pure helpers for Summary ─── */
function computeCalorieTrend(foodLogs) {
  if (!foodLogs || foodLogs.length === 0) return null
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  // Aggregate calories per local day.
  const byDay = new Map()
  for (const l of foodLogs) {
    if (!l.logged_at) continue
    const d = new Date(l.logged_at)
    d.setHours(0, 0, 0, 0)
    const key = d.toDateString()
    byDay.set(key, (byDay.get(key) || 0) + Number(l.calories || 0))
  }
  const day = (offset) => {
    const d = new Date(now)
    d.setDate(d.getDate() - offset)
    return d.toDateString()
  }
  const avgRange = (from, to) => {
    const totals = []
    for (let i = from; i <= to; i++) {
      const v = byDay.get(day(i))
      if (v != null) totals.push(v)
    }
    return totals.length === 0 ? null : totals.reduce((a, b) => a + b, 0) / totals.length
  }
  const thisWeek = avgRange(0, 6)
  const lastWeek = avgRange(7, 13)
  if (thisWeek == null || lastWeek == null) return null
  const delta = Math.round(thisWeek - lastWeek)
  if (Math.abs(delta) < 20) {
    return { delta, arrow: '→', color: 'var(--muted-foreground)' }
  }
  return {
    delta,
    arrow: delta > 0 ? '↑' : '↓',
    color: delta > 0 ? 'var(--warning)' : 'var(--success)',
  }
}

/* ─── Workout summary card ─── */
const MUSCLE_LABEL = {
  cardio: '🔥 Cardio',
  legs: '🦵 Legs',
  push: '💪 Push',
  pull: '🤸 Pull',
  arms: '💪 Arms',
}

function WorkoutSummaryCard({ streak, monthStats, onOpen }) {
  const { workoutsCompleted, exercisesCompleted, topMuscleGroup, activeDays } = monthStats
  // Hide the card entirely if no workouts have ever been logged.
  if (activeDays === 0 && streak === 0) return null

  const stats = [
    { value: workoutsCompleted, label: 'workouts done' },
    { value: exercisesCompleted, label: 'exercises' },
    { value: <><span aria-hidden="true">🔥 </span>{streak}</>, label: 'day streak' },
  ]

  return (
    <section>
      <SectionHeader title="Workout" />
      <button
        type="button"
        onClick={onOpen}
        aria-label="Open Workout"
        className="w-full text-left py-3.5 border-b border-divider active:bg-card-2/60"
      >
        <span className="flex items-center gap-3">
          <span className="grid grid-cols-3 gap-3 flex-1 min-w-0">
            {stats.map(s => (
              <span key={s.label} className="block min-w-0">
                <span className="block nb-figure text-[34px] text-fg tabular-nums">{s.value}</span>
                <span className="block text-[13px] text-muted mt-1 truncate">{s.label}</span>
              </span>
            ))}
          </span>
          <svg className="w-5 h-5 shrink-0 text-pen" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
          </svg>
        </span>
        {topMuscleGroup && (
          <span className="block text-[14px] text-muted mt-3">
            Most trained: <span className="text-fg font-semibold">{MUSCLE_LABEL[topMuscleGroup] || topMuscleGroup}</span>
          </span>
        )}
      </button>
    </section>
  )
}

/**
 * Per-category spend on the ruled lines, each with an orange highlighter
 * bar for its share of the month (orange = money going out). Replaces the
 * old six-colour donut; bars carry the figures without a legend.
 */
function CategoryBreakdown({ expenses, total }) {
  const rows = useMemo(() => {
    const byCategory = new Map()
    for (const e of expenses) {
      const key = e.category || 'other'
      byCategory.set(key, (byCategory.get(key) || 0) + Number(e.amount || 0))
    }
    return [...byCategory.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        label: EXPENSE_CATEGORIES.find(c => c.value === category)?.label || category,
      }))
      .sort((a, b) => b.amount - a.amount)
  }, [expenses])

  const header = <SectionHeader title="By category" meta={rows.length > 0 ? `${rows.length} categor${rows.length === 1 ? 'y' : 'ies'}` : undefined} />

  if (rows.length === 0) {
    return (
      <section>
        {header}
        <p className="nb-hand text-[22px] mt-3">No expenses this month.</p>
      </section>
    )
  }

  const pct = amount => (total > 0 ? Math.round((amount / total) * 100) : 0)
  // A short pen note on the biggest slice when it dominates the month.
  const bigShare = rows.length > 1 && pct(rows[0].amount) >= 40

  return (
    <section>
      {header}
      <Group>
        {rows.map((row, i) => (
          <div key={row.category} className="py-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 flex items-baseline gap-2">
                <span className="text-[16px] font-medium text-fg truncate">
                  <span aria-hidden="true">{getCategoryEmoji(row.category)}</span> {capitalise(row.label)}
                </span>
                {i === 0 && bigShare && (
                  <span className="nb-hand text-[19px] shrink-0" style={{ color: 'var(--wi-orange)' }}>the big one</span>
                )}
              </p>
              <p className="text-[16px] font-bold text-fg tabular-nums shrink-0">
                {formatCurrency(row.amount)}
                <span className="text-muted font-normal text-[14px]"> · {pct(row.amount)}%</span>
              </p>
            </div>
            <MarkerBar value={total > 0 ? row.amount / total : 0} tone="orange" height={12} className="mt-2" />
          </div>
        ))}
      </Group>
    </section>
  )
}

function capitalise(text) {
  return typeof text === 'string' && text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}
