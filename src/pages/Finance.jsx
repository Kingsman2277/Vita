import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import DayPicker from '../components/DayPicker'
import JumpToTodayButton from '../components/JumpToTodayButton'
import {
  AppHeader, BottomSheet as Modal, Button, ColorCard, DrawnLine, EmptyState, Group,
  HandBox, Highlight, ListRow, MarkerBar, MonthPill, Scribble, SectionHeader, Skeleton,
} from '../components/ui'
import { useExpenses } from '../hooks/useExpenses'
import { useBudget } from '../hooks/useBudget'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { filterByMonth, filterByDay, getDaysWithData } from '../lib/dateFilters'
import { isDiscretionary, reconcileTotals } from '../lib/financeReconciliation'
import {
  formatCurrency, formatDate, getToday,
  BUDGET_ALLOCATIONS, EXPENSE_CATEGORIES, getCategoryEmoji,
} from '../lib/helpers'

// Wealth → Expenses (redesign D × C: notebook words, printed numbers,
// colour cards). The month's spending on a taped-in orange card, budgets
// as highlighter bars on the ruled lines, and the expenses themselves
// straight on the page. Work-reimbursable rows get a mustard swipe: that
// money still has to be claimed back.

const DOT_OUT = 'var(--wi-orange-fill)'
const DOT_CLAIM = 'var(--wi-mustard-fill)'
// .nb-hand sets its own pen colour outside Tailwind's layers, so a
// handwritten nudge in another colour has to say so inline.
const PEN_ORANGE = { color: 'var(--wi-orange)' }

function categoryLabel(value) {
  return EXPENSE_CATEGORIES.find(c => c.value === value)?.label || value
}

// Whole dollars for budget lines ("$402 of $500"), as in the mockup.
function dollars(n) {
  return formatCurrency(Math.round(Number(n) || 0)).replace(/\.00$/, '')
}

function Amount({ value }) {
  // Cents step back.
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}<span className="text-[0.42em] tracking-normal opacity-85">.{cents}</span></>
}

// A category pill outlined in pen; the chosen one is filled orange and
// casts the pen's hard shadow (the "Log something" sheet's chips).
function CategoryPill({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap min-h-11 px-4 rounded-[14px] border-[1.6px] border-pen text-[15px] font-semibold ${
        active ? 'text-white' : 'bg-card text-pen'
      }`}
      style={active ? { background: 'var(--nb-orange)', boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}
    >
      {children}
    </button>
  )
}

function FieldLabel({ htmlFor, children }) {
  return <label htmlFor={htmlFor} className="wi-label block mb-1.5">{children}</label>
}

// Inputs written on the page's line: no box, a pen underline.
const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

// The fields shared by the add and edit sheets.
function ExpenseFields({ form, setForm, idPrefix, autoFocus = false }) {
  return (
    <div className="flex flex-col gap-6 mb-6">
      <div>
        <FieldLabel htmlFor={`${idPrefix}-amount`}>How much</FieldLabel>
        <div className="flex items-baseline gap-1 text-fg">
          <span className="nb-figure text-[40px]" aria-hidden="true">$</span>
          <input
            id={`${idPrefix}-amount`}
            placeholder="0.00"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={form.amount}
            onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
            className="nb-figure min-w-0 flex-1 bg-transparent border-0 !p-0 text-[44px] text-fg focus:shadow-none"
            required
            autoFocus={autoFocus}
          />
        </div>
        <Scribble width={170} />
      </div>

      <div>
        <FieldLabel htmlFor={`${idPrefix}-note`}>What for</FieldLabel>
        <input
          id={`${idPrefix}-note`}
          placeholder="Note (optional)"
          value={form.note}
          onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
          className={LINE_INPUT}
        />
      </div>

      <div>
        <p className="wi-label mb-2">Category</p>
        <div className="flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map(c => (
            <CategoryPill key={c.value} active={form.category === c.value} onClick={() => setForm(f => ({ ...f, category: c.value }))}>
              {c.label}
            </CategoryPill>
          ))}
        </div>
      </div>

      <div>
        <FieldLabel htmlFor={`${idPrefix}-date`}>When</FieldLabel>
        <input
          id={`${idPrefix}-date`}
          type="date"
          value={form.date}
          onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
          className={LINE_INPUT}
        />
      </div>

      {/* Work reimbursable. `is_recurring` is the column name; it means
          work reimbursable, not a repeating expense. */}
      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
        <input
          type="checkbox"
          role="switch"
          aria-checked={form.is_recurring}
          checked={form.is_recurring}
          onChange={e => setForm(f => ({ ...f, is_recurring: e.target.checked }))}
          className="sr-only peer"
        />
        <span className="shrink-0 rounded-[6px] peer-focus-visible:outline-2 peer-focus-visible:outline-accent peer-focus-visible:outline-offset-2">
          <HandBox checked={form.is_recurring} />
        </span>
        <span className="min-w-0">
          <span className="block text-[16px] font-semibold text-fg">Work reimbursable</span>
          <span className="block text-[13px] text-muted">Tracked but won't count against your budget</span>
        </span>
      </label>
    </div>
  )
}

export default function Finance() {
  const navigate = useNavigate()
  const { expenses, loading, addExpense, updateExpense, deleteExpense } = useExpenses()
  const { discretionary } = useBudget()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const [showAll, setShowAll] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [drillCategory, setDrillCategory] = useState(null)
  const [editingExpense, setEditingExpense] = useState(null)
  const [filter, setFilter] = useState('all')
  const [selectedDay, setSelectedDay] = useState(new Date().getDate())
  const [form, setForm] = useState({ amount: '', category: 'groceries', note: '', date: getToday(), is_recurring: false })
  const [editForm, setEditForm] = useState({ amount: '', category: 'groceries', note: '', date: '', is_recurring: false })

  // Three-step filter: month → day → category (memoized)
  const monthExpenses = useMemo(
    () => filterByMonth(expenses, selectedMonth.year, selectedMonth.month, 'date'),
    [expenses, selectedMonth.year, selectedMonth.month]
  )
  const dayExpenses = useMemo(
    () => filterByDay(monthExpenses, selectedDay, 'date'),
    [monthExpenses, selectedDay]
  )
  const filtered = useMemo(
    () => filter === 'all' ? dayExpenses : dayExpenses.filter(e => e.category === filter),
    [dayExpenses, filter]
  )
  const monthTotal = useMemo(
    () => monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0),
    [monthExpenses]
  )
  const dayTotal = useMemo(
    () => dayExpenses.reduce((sum, e) => sum + Number(e.amount), 0),
    [dayExpenses]
  )
  const expDaysWithData = useMemo(
    () => getDaysWithData(monthExpenses, 'date'),
    [monthExpenses]
  )

  // Cumulative discretionary spend, one point per elapsed day. Reuses the
  // same isDiscretionary predicate as the Budget tiles so the curve and
  // the tiles can never tell different stories.
  // Discretionary-only month total. `monthTotal` above counts every row
  // (including work-reimbursable ones) and still drives the list header;
  // the budget maths has always been discretionary-only, and Home and the
  // Budget screen both report this figure.
  const monthDiscretionary = useMemo(
    () => monthExpenses.filter(isDiscretionary).reduce((sum, e) => sum + Number(e.amount || 0), 0),
    [monthExpenses]
  )

  const spendSeries = useMemo(() => {
    const dayCount = new Date(selectedMonth.year, selectedMonth.month + 1, 0).getDate()
    const perDay = new Array(dayCount + 1).fill(0)
    for (const e of monthExpenses) {
      if (!isDiscretionary(e)) continue
      const day = Number(String(e.date).slice(8, 10))
      if (day >= 1 && day <= dayCount) perDay[day] += Number(e.amount || 0)
    }
    const monthShort = new Date(selectedMonth.year, selectedMonth.month, 1)
      .toLocaleDateString('en-CA', { month: 'short' })
    // Stop at today in the current month — a flat line to month end would
    // read as "spent nothing for a week".
    const lastDay = isCurrentMonth ? new Date().getDate() : dayCount
    const out = []
    let running = 0
    for (let day = 1; day <= lastDay; day++) {
      running += perDay[day]
      out.push({ d: `${monthShort} ${day}`, total: Math.round(running * 100) / 100 })
    }
    return out
  }, [monthExpenses, selectedMonth.year, selectedMonth.month, isCurrentMonth])

  // Per-category spend for the Budgets card, from the same reconciliation
  // helper the Budget screen uses — integer-cent math, legacy category
  // names folded in.
  const topBudgets = useMemo(() => {
    const byCategory = reconcileTotals(monthExpenses.filter(isDiscretionary), { source: 'Finance.Budgets' }).byCategory
    return BUDGET_ALLOCATIONS
      .map(({ category, label: name, percent }) => {
        const allocated = discretionary * (percent / 100)
        const spent = byCategory[category] || 0
        return { category, name, allocated, spent, used: allocated > 0 ? spent / allocated : 0 }
      })
      .sort((a, b) => b.used - a.used)
      .slice(0, 3)
  }, [monthExpenses, discretionary])

  // The default list is the month's latest few; "View all" reveals the
  // day picker and the full filtered list.
  const recent = useMemo(() => {
    const scoped = filter === 'all' ? monthExpenses : monthExpenses.filter(e => e.category === filter)
    return [...scoped].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5)
  }, [monthExpenses, filter])

  const visible = showAll ? filtered : recent

  // Reset day when month changes
  const monthKey = `${selectedMonth.year}-${selectedMonth.month}`
  const [prevMonthKey, setPrevMonthKey] = useState(monthKey)
  if (monthKey !== prevMonthKey) { setPrevMonthKey(monthKey); setSelectedDay(null) }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const amt = Number(form.amount)
    if (!form.amount || Number.isNaN(amt) || amt <= 0) {
      toast.error('Enter an amount')
      return
    }
    try {
      await addExpense({ amount: amt, category: form.category, note: form.note || null, date: form.date, is_recurring: form.is_recurring })
      toast.success('Expense added!')
      setModalOpen(false)
      setForm({ amount: '', category: 'groceries', note: '', date: getToday(), is_recurring: false })
    } catch (err) {
      console.error('addExpense error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const openEditExpense = (exp) => {
    setEditingExpense(exp)
    setEditForm({
      amount: String(exp.amount),
      category: exp.category || 'food',
      note: exp.note || '',
      date: exp.date,
      is_recurring: exp.is_recurring || false,
    })
    setEditModalOpen(true)
  }

  const handleEditExpense = async (e) => {
    e.preventDefault()
    if (!editingExpense) return
    const amt = Number(editForm.amount)
    if (!editForm.amount || Number.isNaN(amt) || amt <= 0) {
      toast.error('Enter an amount')
      return
    }
    try {
      await updateExpense(editingExpense.id, {
        amount: amt,
        category: editForm.category,
        note: editForm.note || null,
        date: editForm.date,
        is_recurring: editForm.is_recurring,
      })
      toast.success('Updated!')
      setEditModalOpen(false)
      setEditingExpense(null)
    } catch (err) {
      console.error('updateExpense error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const handleDeleteFromEdit = async () => {
    if (!editingExpense) return
    try {
      await deleteExpense(editingExpense.id)
      toast.success('Deleted!')
      setEditModalOpen(false)
      setEditingExpense(null)
    } catch (err) {
      console.error('deleteExpense error:', err)
      toast.error(err?.message || 'Failed to delete')
    }
  }

  const openAdd = () => {
    setForm({ amount: '', category: 'groceries', note: '', date: getToday(), is_recurring: false })
    setModalOpen(true)
  }

  // The spend line on the orange card: cumulative discretionary spend as a
  // share of the budget, so the dashed diagonal is an even pace through the
  // month. With no budget set it is scaled to its own peak, without pace.
  const dayCount = new Date(selectedMonth.year, selectedMonth.month + 1, 0).getDate()
  const curveScale = discretionary > 0
    ? discretionary
    : Math.max(1, ...spendSeries.map(p => p.total))
  const curve = spendSeries.length > 1
    ? [[0, 0], ...spendSeries.map((p, i) => [(i + 1) / dayCount, Math.min(1.05, p.total / curveScale)])]
    : []
  // Where the month is today, for the pace tick on each budget bar.
  const monthPace = isCurrentMonth ? new Date().getDate() / dayCount : undefined
  const left = discretionary - monthDiscretionary

  return (
    <div className="page-container">
      {/* The month control sits under the title: beside it, the
          handwritten title and the pill don't both fit on a phone. */}
      <div>
        <AppHeader caption="Wealth" title="Expenses" />
        <div className="flex mt-4">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={() => { goToPrev(); setSelectedDay(null) }}
            onNext={() => { goToNext(); setSelectedDay(null) }}
            onToday={() => { goToCurrentMonth(); setSelectedDay(new Date().getDate()) }}
          />
        </div>
      </div>

      {/* The month's spending, taped in: orange is money going out. */}
      <ColorCard tone="orange" tilt={-1}>
        <p className="nb-kicker">{isCurrentMonth ? 'Spent this month' : `Spent in ${label}`}</p>
        <p className="nb-figure text-[56px] mt-1.5"><Amount value={monthDiscretionary} /></p>
        {discretionary > 0 && (
          <span className="nb-chip mt-3 tabular-nums">
            {left >= 0
              ? `${formatCurrency(left)} left of ${formatCurrency(discretionary)}`
              : `Over by ${formatCurrency(-left)} · budget ${formatCurrency(discretionary)}`}
          </span>
        )}
        {curve.length > 1 && (
          <div className="flex items-end gap-3 mt-3">
            <p className="nb-hand text-[18px] font-semibold flex-1 min-w-0" style={{ color: 'inherit' }}>
              {discretionary > 0 ? 'the dashes are budget pace' : 'your spending this month'}
            </p>
            <DrawnLine
              points={curve}
              pace={discretionary > 0}
              color="var(--nb-on-orange)"
              width={170}
              height={84}
              className="shrink-0 w-[56%] max-w-[200px] h-auto overflow-visible"
            />
          </div>
        )}
      </ColorCard>

      {/* Budgets: highlighter bars against each limit, on the ruled lines. */}
      {discretionary > 0 && (
        <section>
          <SectionHeader title="Budgets" action={{ label: 'View all', onClick: () => navigate('/money/budget') }} />
          <Group>
            {topBudgets.map(b => {
              const over = b.spent > b.allocated
              return (
                <div key={b.category} className="py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="flex items-baseline gap-2 min-w-0">
                      <span className="text-[16px] font-semibold text-fg truncate">{b.name}</span>
                      {over && (
                        <span className="nb-hand text-[19px] shrink-0" style={PEN_ORANGE}>
                          over by {dollars(b.spent - b.allocated)}
                        </span>
                      )}
                    </p>
                    <p className="text-[15px] shrink-0 tabular-nums">
                      <span className={`font-bold ${over ? 'text-accent' : 'text-fg'}`}>{dollars(b.spent)}</span>
                      <span className="text-muted"> of {dollars(b.allocated)}</span>
                    </p>
                  </div>
                  <MarkerBar value={b.used} pace={monthPace} className="mt-2" />
                </div>
              )
            })}
          </Group>
        </section>
      )}

      {/* Recent: the category filter, then the expenses on the ruled lines. */}
      <section>
        <SectionHeader
          title="Recent"
          action={{ label: showAll ? 'Show less' : 'View all', onClick: () => setShowAll(v => !v) }}
        />

        {/* Scrolls sideways and bleeds off the right edge on purpose; the
            pills never wrap or shrink. */}
        <div
          className="flex gap-2 overflow-x-auto scrollbar-none -mr-[18px] pr-[18px] pt-3 pb-1"
          role="group"
          aria-label="Filter by category"
        >
          <CategoryPill active={filter === 'all'} onClick={() => setFilter('all')}>All</CategoryPill>
          {EXPENSE_CATEGORIES.map(c => (
            <CategoryPill key={c.value} active={filter === c.value} onClick={() => setFilter(c.value)}>
              {c.label}
            </CategoryPill>
          ))}
        </div>

        {showAll && (
          <div className="flex flex-col gap-2 mt-3">
            <DayPicker
              year={selectedMonth.year}
              month={selectedMonth.month}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
              daysWithData={expDaysWithData}
            />
            <JumpToTodayButton
              isCurrentMonth={isCurrentMonth}
              selectedDay={selectedDay}
              onJump={() => { goToCurrentMonth(); setSelectedDay(new Date().getDate()) }}
            />
          </div>
        )}

        {loading ? (
          <div className="flex flex-col gap-2 mt-3">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} height={56} radius={14} />)}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={isCurrentMonth ? 'No expenses yet' : `No expenses in ${label}`}
            desc={isCurrentMonth
              ? 'Start tracking your spending to see where your money goes.'
              : 'Try navigating to a different month.'}
            action={isCurrentMonth ? <Button size="md" onClick={openAdd}>Add your first expense</Button> : null}
          />
        ) : (
          <Group className="mt-1">
            {visible.map(exp => {
              const title = exp.note || categoryLabel(exp.category)
              return (
                <ListRow
                  key={exp.id}
                  divider={false}
                  dot={exp.is_recurring ? DOT_CLAIM : DOT_OUT}
                  title={<span className="font-semibold">{exp.is_recurring ? <Highlight>{title}</Highlight> : title}</span>}
                  meta={
                    <span className="text-[13px] min-w-0">
                      {categoryLabel(exp.category)} · {formatDate(exp.date)}
                      {/* `is_recurring` is the column name; it means work
                          reimbursable, not a repeating expense. */}
                      {exp.is_recurring && ' · reimbursable'}
                    </span>
                  }
                  amount={<span className="font-bold">{`−${formatCurrency(exp.amount)}`}</span>}
                  onClick={() => openEditExpense(exp)}
                />
              )
            })}
          </Group>
        )}
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add expense">
        <form onSubmit={handleSubmit}>
          <ExpenseFields form={form} setForm={setForm} idPrefix="add-expense" autoFocus />
          <Button type="submit" full>Save expense</Button>
        </form>
      </Modal>

      {/* Edit Expense Modal */}
      <Modal open={editModalOpen} onClose={() => { setEditModalOpen(false); setEditingExpense(null) }} title="Edit expense">
        <form onSubmit={handleEditExpense}>
          <ExpenseFields form={editForm} setForm={setEditForm} idPrefix="edit-expense" />
          <div className="flex gap-3">
            <Button variant="secondary" onClick={handleDeleteFromEdit} className="flex-1 !text-danger !border-danger">
              Delete
            </Button>
            <Button type="submit" className="flex-1">
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Monthly Summary Modal */}
      <Modal open={summaryOpen} onClose={() => setSummaryOpen(false)} title={`${label} summary`}>
        <SummaryView
          monthExpenses={monthExpenses}
          monthTotal={monthTotal}
          onCategoryClick={(cat) => { setDrillCategory(cat); setSummaryOpen(false) }}
        />
      </Modal>

      {/* Category Drill-down Modal */}
      <Modal
        open={drillCategory !== null}
        onClose={() => setDrillCategory(null)}
        title={`${getCategoryEmoji(drillCategory)} ${drillCategory ? drillCategory.charAt(0).toUpperCase() + drillCategory.slice(1) : ''} — ${label}`}
      >
        <CategoryDrillDown
          expenses={monthExpenses.filter(e => e.category === drillCategory)}
          onBack={() => { setDrillCategory(null); setSummaryOpen(true) }}
        />
      </Modal>
    </div>
  )
}

/* ─── Summary View (inside modal) ─── */
function SummaryView({ monthExpenses, monthTotal, onCategoryClick }) {
  // Build category totals
  const catTotals = {}
  for (const e of monthExpenses) {
    const cat = e.category || 'other'
    if (!catTotals[cat]) catTotals[cat] = { total: 0, count: 0, recurring: 0 }
    catTotals[cat].total += Number(e.amount)
    catTotals[cat].count += 1
    if (e.is_recurring) catTotals[cat].recurring += Number(e.amount)
  }

  // Sort by total descending
  const sorted = Object.entries(catTotals).sort((a, b) => b[1].total - a[1].total)

  if (sorted.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="nb-hand text-[24px]">No expenses this month</p>
      </div>
    )
  }

  return (
    <div>
      {/* Total */}
      <div className="mb-5">
        <p className="wi-label">Total spent</p>
        <p className="nb-figure text-[44px] text-fg mt-1.5"><Amount value={monthTotal} /></p>
        <p className="text-[13px] text-muted mt-1.5 tabular-nums">{monthExpenses.length} transactions</p>
      </div>

      {/* Category bars on the ruled lines */}
      <Group>
        {sorted.map(([cat, data]) => {
          const pct = monthTotal > 0 ? (data.total / monthTotal) * 100 : 0
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onCategoryClick(cat)}
              className="w-full text-left py-3 min-h-11"
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate">
                  <span className="text-[16px] font-semibold text-fg">{categoryLabel(cat)}</span>
                  <span className="text-[13px] text-muted ml-2 tabular-nums">({data.count})</span>
                </p>
                <p className="shrink-0 tabular-nums">
                  <span className="text-[16px] font-bold text-fg">{formatCurrency(data.total)}</span>
                  <span className="text-[13px] text-muted ml-2">{pct.toFixed(0)}%</span>
                </p>
              </div>
              <MarkerBar value={pct / 100} tone="orange" className="mt-2" />
              {data.recurring > 0 && (
                <p className="text-[13px] text-muted mt-1.5 tabular-nums">
                  {formatCurrency(data.recurring)} reimbursable · {formatCurrency(data.total - data.recurring)} out of pocket
                </p>
              )}
            </button>
          )
        })}
      </Group>

      <p className="nb-hand text-[19px] text-center mt-4">tap a category to see it day by day</p>
    </div>
  )
}

/* ─── Category Drill-down (inside modal) ─── */
function CategoryDrillDown({ expenses, onBack }) {
  const total = expenses.reduce((s, e) => s + Number(e.amount), 0)

  // Group by date
  const byDate = {}
  for (const e of expenses) {
    const dateLabel = formatDate(e.date)
    if (!byDate[dateLabel]) byDate[dateLabel] = []
    byDate[dateLabel].push(e)
  }

  return (
    <div>
      {/* Back button */}
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 min-h-11 -mt-2 mb-2 text-[15px] text-accent font-bold">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
        Back to summary
      </button>

      {/* Total for this category */}
      <div className="mb-5">
        <p className="nb-figure text-[44px] text-fg"><Amount value={total} /></p>
        <p className="text-[13px] text-muted mt-1.5 tabular-nums">{expenses.length} transaction{expenses.length !== 1 ? 's' : ''}</p>
      </div>

      {/* Day-by-day entries */}
      <div className="flex flex-col gap-5">
        {Object.entries(byDate).map(([date, items]) => {
          const dayTotal = items.reduce((s, e) => s + Number(e.amount), 0)
          return (
            <div key={date}>
              <div className="flex justify-between items-baseline pb-1 border-b border-divider">
                <p className="wi-label">{date}</p>
                <p className="text-[13px] font-bold text-fg tabular-nums">{formatCurrency(dayTotal)}</p>
              </div>
              <Group>
                {items.map(e => (
                  <div key={e.id} className="flex justify-between items-center gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-fg truncate">
                        {e.is_recurring ? <Highlight>{e.note || categoryLabel(e.category)}</Highlight> : (e.note || categoryLabel(e.category))}
                      </p>
                      {e.is_recurring && <p className="text-[13px] text-muted">Reimbursable</p>}
                    </div>
                    <p className="shrink-0 text-[15px] font-bold text-fg tabular-nums">{formatCurrency(e.amount)}</p>
                  </div>
                ))}
              </Group>
            </div>
          )
        })}
      </div>
    </div>
  )
}
