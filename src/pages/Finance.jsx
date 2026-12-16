import { useState, useMemo } from 'react'
import toast from 'react-hot-toast'
import {
  AppHeader, BottomSheet as Modal, Button, EmptyState, Group,
  HandBox, Highlight, ListRow, MonthPill, Scribble, Skeleton, Sticky,
} from '../components/ui'
import { useExpenses } from '../hooks/useExpenses'
import { useMonthNavigation } from '../hooks/useMonthNavigation'
import { filterByMonth } from '../lib/dateFilters'
import { isDiscretionary } from '../lib/financeReconciliation'
import { formatCurrency, formatDate, getToday, EXPENSE_CATEGORIES } from '../lib/helpers'
import { accountShortName, isFromBank } from '../lib/moneyHub'

// Wealth → Expenses: the log. What did I buy? Search it, filter it, read it
// a day at a time, fix a row. How much is left lives on Budget, and how
// spending is trending lives on Insights, so this page doesn't repeat them.
// Work-reimbursable rows get a mustard swipe: that money still has to be
// claimed back.

const DOT_OUT = 'var(--wi-orange-fill)'
const DOT_CLAIM = 'var(--wi-mustard-fill)'

function categoryLabel(value) {
  return EXPENSE_CATEGORIES.find(c => c.value === value)?.label || value
}

const PAID_WITH = [
  { value: 'debit', label: 'Debit' },
  { value: 'visa', label: 'Visa' },
  { value: 'cash', label: 'Cash' },
]

// "Visa · from bank" / "Debit · you logged": why the row is here.
// Rows from before the bank feed (Dec 1) have no ledger row: no label.
function originOf(exp) {
  if (!exp.tx_id) return null
  if (exp.tx && isFromBank(exp.tx)) {
    const kind = exp.paid_with === 'visa' ? 'credit_card' : 'chequing'
    return `${accountShortName(kind)} · from bank`
  }
  return `${PAID_WITH.find(p => p.value === exp.paid_with)?.label || 'Debit'} · you logged`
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
function ExpenseFields({ form, setForm, idPrefix, autoFocus = false, fromBank = false }) {
  return (
    <div className="flex flex-col gap-6 mb-6">
      {fromBank && (
        <p className="text-[14px] text-muted -mb-2">
          From your bank. The amount, date and card come from CIBC; you can change the name, category and work tag.
        </p>
      )}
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
            disabled={fromBank}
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
          disabled={fromBank}
        />
      </div>

      {!fromBank && (
        <div>
          <p className="wi-label mb-2">Paid with</p>
          <div className="flex flex-wrap gap-2">
            {PAID_WITH.map(p => (
              <CategoryPill key={p.value} active={form.paid_with === p.value} onClick={() => setForm(f => ({ ...f, paid_with: p.value }))}>
                {p.label}
              </CategoryPill>
            ))}
          </div>
          <p className="text-[13px] text-muted mt-2">
            {form.paid_with === 'visa'
              ? 'Visa buys come in from your bank on their own. If you log one first, Vita matches it up when the bank reports it.'
              : 'It shows on Money Hub too, and comes off your balance.'}
          </p>
        </div>
      )}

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

// "Mon, Dec 14" for the day headings in the log.
function dayHeading(date) {
  const rel = formatDate(date)
  if (rel === 'Today' || rel === 'Yesterday') return rel
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })
}

const EMPTY_FORM = () => ({ amount: '', category: 'groceries', note: '', date: getToday(), is_recurring: false, paid_with: 'debit' })

export default function Finance() {
  const { expenses, loading, addExpense, updateExpense, deleteExpense } = useExpenses()
  const { selectedMonth, goToPrev, goToNext, goToCurrentMonth, isCurrentMonth, label } = useMonthNavigation()
  const [modalOpen, setModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState(null)
  // 'all', a category value, or 'work' (reimbursable rows only).
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [editForm, setEditForm] = useState({ amount: '', category: 'groceries', note: '', date: '', is_recurring: false, paid_with: 'debit' })

  const monthExpenses = useMemo(
    () => filterByMonth(expenses, selectedMonth.year, selectedMonth.month, 'date'),
    [expenses, selectedMonth.year, selectedMonth.month]
  )

  // Work-reimbursable rows this month: money still to claim back.
  const toClaim = useMemo(() => monthExpenses.filter(e => !isDiscretionary(e)), [monthExpenses])
  const toClaimTotal = useMemo(() => toClaim.reduce((s, e) => s + Number(e.amount || 0), 0), [toClaim])

  // Filter, then search the notes (and category names).
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return monthExpenses.filter(e => {
      if (filter === 'work' && isDiscretionary(e)) return false
      if (filter !== 'all' && filter !== 'work' && e.category !== filter) return false
      if (!q) return true
      return `${e.note || ''} ${categoryLabel(e.category)}`.toLowerCase().includes(q)
    })
  }, [monthExpenses, filter, query])

  const shownTotal = useMemo(() => shown.reduce((s, e) => s + Number(e.amount || 0), 0), [shown])

  // The log, a day at a time, newest first.
  const days = useMemo(() => {
    const map = new Map()
    for (const e of [...shown].sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
      const key = String(e.date).slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(e)
    }
    return [...map.entries()].map(([date, items]) => ({
      date,
      items,
      total: items.reduce((s, e) => s + Number(e.amount || 0), 0),
    }))
  }, [shown])

  const filtering = filter !== 'all' || query.trim() !== ''

  const handleSubmit = async (e) => {
    e.preventDefault()
    const amt = Number(form.amount)
    if (!form.amount || Number.isNaN(amt) || amt <= 0) {
      toast.error('Enter an amount')
      return
    }
    try {
      await addExpense({ amount: amt, category: form.category, note: form.note || null, date: form.date, is_recurring: form.is_recurring, paid_with: form.paid_with })
      toast.success('Expense added!')
      setModalOpen(false)
      setForm(EMPTY_FORM())
    } catch (err) {
      console.error('addExpense error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const openEditExpense = (exp) => {
    setEditingExpense(exp)
    setEditForm({
      amount: String(exp.amount),
      category: exp.category || 'other',
      note: exp.note || '',
      date: exp.date,
      is_recurring: exp.is_recurring || false,
      paid_with: exp.paid_with || 'debit',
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
        paid_with: editForm.paid_with,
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
    setForm(EMPTY_FORM())
    setModalOpen(true)
  }

  return (
    <div className="page-container">
      <div>
        <AppHeader
          caption="Wealth"
          title="Expenses"
          right={<Button variant="secondary" size="sm" onClick={openAdd} aria-label="Add expense">+ Add</Button>}
        />
        <div className="flex items-center justify-between gap-3 mt-4">
          <MonthPill
            label={label}
            isCurrentMonth={isCurrentMonth}
            onPrev={goToPrev}
            onNext={goToNext}
            onToday={goToCurrentMonth}
          />
          {!loading && (
            <p className="text-[14px] text-muted tabular-nums text-right">
              {shown.length} {shown.length === 1 ? 'entry' : 'entries'} · <span className="font-bold text-fg">{formatCurrency(shownTotal)}</span>
            </p>
          )}
        </div>
      </div>

      {/* Money to claim back from work: tap to see just those rows. */}
      {toClaim.length > 0 && (
        <Sticky
          as="button"
          type="button"
          tilt={-1.2}
          onClick={() => setFilter(f => (f === 'work' ? 'all' : 'work'))}
          aria-pressed={filter === 'work'}
          className="block ml-2 w-[min(300px,90%)]"
        >
          <p className="nb-hand text-[22px]" style={{ color: 'inherit' }}>to claim back from work</p>
          <p className="nb-figure text-[38px] mt-1 tabular-nums"><Amount value={toClaimTotal} /></p>
          <p className="text-[14px] font-semibold mt-1">
            {toClaim.length} item{toClaim.length === 1 ? '' : 's'} · {filter === 'work' ? 'showing them below' : 'tap to see them'}
          </p>
        </Sticky>
      )}

      <section>
        <label htmlFor="expense-search" className="sr-only">Search expenses</label>
        <input
          id="expense-search"
          type="search"
          placeholder="Search: Walmart, Tesla, pho…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          className={LINE_INPUT}
        />

        {/* Scrolls sideways and bleeds off the right edge on purpose; the
            pills never wrap or shrink. */}
        <div
          className="flex gap-2 overflow-x-auto scrollbar-none -mr-[18px] pr-[18px] pt-3 pb-1"
          role="group"
          aria-label="Filter expenses"
        >
          <CategoryPill active={filter === 'all'} onClick={() => setFilter('all')}>All</CategoryPill>
          {toClaim.length > 0 && (
            <CategoryPill active={filter === 'work'} onClick={() => setFilter('work')}>Work</CategoryPill>
          )}
          {EXPENSE_CATEGORIES.map(c => (
            <CategoryPill key={c.value} active={filter === c.value} onClick={() => setFilter(c.value)}>
              {c.label}
            </CategoryPill>
          ))}
        </div>

        {loading ? (
          <div className="flex flex-col gap-2 mt-3">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} height={56} radius={14} />)}
          </div>
        ) : days.length === 0 ? (
          filtering ? (
            <EmptyState
              title="Nothing matches"
              desc={`No ${filter === 'work' ? 'work ' : ''}expenses${query.trim() ? ` for “${query.trim()}”` : ''} in ${label}.`}
              action={<Button size="md" variant="secondary" onClick={() => { setFilter('all'); setQuery('') }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              title={isCurrentMonth ? 'No expenses yet' : `No expenses in ${label}`}
              desc={isCurrentMonth
                ? 'Start tracking your spending to see where your money goes.'
                : 'Try navigating to a different month.'}
              action={isCurrentMonth ? <Button size="md" onClick={openAdd}>Add your first expense</Button> : null}
            />
          )
        ) : (
          <div className="flex flex-col gap-5 mt-4">
            {days.map(day => (
              <div key={day.date}>
                <div className="flex justify-between items-baseline pb-1 border-b border-divider">
                  <p className="wi-label">{dayHeading(day.date)}</p>
                  <p className="text-[13px] font-bold text-fg tabular-nums">{formatCurrency(day.total)}</p>
                </div>
                <Group>
                  {day.items.map(exp => {
                    const title = exp.note || categoryLabel(exp.category)
                    return (
                      <ListRow
                        key={exp.id}
                        divider={false}
                        dot={exp.is_recurring ? DOT_CLAIM : DOT_OUT}
                        title={<span className="font-semibold">{exp.is_recurring ? <Highlight>{title}</Highlight> : title}</span>}
                        meta={
                          <span className="text-[13px] min-w-0">
                            {categoryLabel(exp.category)}{originOf(exp) ? ` · ${originOf(exp)}` : ''}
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
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add expense">
        <form onSubmit={handleSubmit}>
          <ExpenseFields form={form} setForm={setForm} idPrefix="add-expense" autoFocus />
          <Button type="submit" full>Save expense</Button>
        </form>
      </Modal>

      <Modal open={editModalOpen} onClose={() => { setEditModalOpen(false); setEditingExpense(null) }} title="Edit expense">
        <form onSubmit={handleEditExpense}>
          <ExpenseFields form={editForm} setForm={setEditForm} idPrefix="edit-expense" fromBank={!!(editingExpense?.tx && isFromBank(editingExpense.tx))} />
          <div className="flex gap-3">
            {/* A bank row stays: it's real money. Fix it on Money Hub instead. */}
            {!(editingExpense?.tx && isFromBank(editingExpense.tx)) && (
              <Button variant="secondary" onClick={handleDeleteFromEdit} className="flex-1 !text-danger !border-danger">
                Delete
              </Button>
            )}
            <Button type="submit" className="flex-1">
              Save changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
