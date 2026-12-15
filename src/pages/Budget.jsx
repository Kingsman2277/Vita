import { useState, useMemo, useEffect } from 'react'
import toast from 'react-hot-toast'
import SkeletonLoader from '../components/SkeletonLoader'
import SavingsGoalCard from '../components/SavingsGoalCard'
import { AppHeader, BottomSheet, Button, ColorCard, Group, MarkerBar, SectionHeader } from '../components/ui'
import { useBudget } from '../hooks/useBudget'
import { useExpenses } from '../hooks/useExpenses'
import { formatCurrency, formatDate, BUDGET_ALLOCATIONS } from '../lib/helpers'
import { monthPace } from '../lib/today'
import {
  getMonthExpenses,
  isDiscretionary,
  normalizeCategory,
  reconcileTotals,
} from '../lib/financeReconciliation'

// Wealth · Budget (redesign D × C). What's been spent against the month's
// spending money, printed big with a highlighter bar and a pen tick for
// pace; each category on the ruled lines; the savings goal on a black
// card; and the bills that come out every month, grouped.

// Inputs written on the page's line: no box, a pen underline.
const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

const RECURRING_CATS = [
  ['subscription', 'Subscriptions'],
  ['housing', 'Housing'],
  ['car', 'Car'],
  ['family', 'Family'],
  ['other', 'Other'],
]

function money0(n) {
  return formatCurrency(Math.round(n)).replace(/\.00$/, '')
}

function Amount({ value }) {
  // Cents step back.
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}<span className="text-[0.42em] tracking-normal opacity-85">.{cents}</span></>
}

function Field({ label, id, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="wi-label">{label}</label>
      {children}
    </div>
  )
}

function FlowRow({ label, value, tone, bold }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2 ${bold ? 'border-t-2 border-pen mt-1 pt-2.5' : ''}`}>
      <span className={bold ? 'font-bold text-fg' : 'text-fg-2'}>{label}</span>
      <span className={`tabular-nums font-bold ${tone || 'text-fg'}`}>{value}</span>
    </div>
  )
}

export default function Budget() {
  const { budget, recurring, loading, saveBudget, addRecurring, updateRecurring, deleteRecurring, totalRecurring, monthlyIncome, savingsTarget, discretionary } = useBudget()
  const { expenses, monthlyTotal } = useExpenses()
  const [editBudget, setEditBudget] = useState(false)
  const [addRecModal, setAddRecModal] = useState(false)
  const [editRecModal, setEditRecModal] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [incomeForm, setIncomeForm] = useState('')
  const [savingsForm, setSavingsForm] = useState('')
  const [recForm, setRecForm] = useState({ name: '', amount: '', day_of_month: '1', category: '' })
  const [expandedCats, setExpandedCats] = useState({})
  const [cashFlowOpen, setCashFlowOpen] = useState(false)

  const spentSoFar = monthlyTotal
  const canSpend = discretionary - spentSoFar

  const openEditBudget = () => {
    setIncomeForm(String(budget?.monthly_income || ''))
    setSavingsForm(String(budget?.savings_target || ''))
    setEditBudget(true)
  }

  const openEditRecurring = (item) => {
    setEditingItem(item)
    setRecForm({
      name: item.name,
      amount: String(item.amount),
      day_of_month: String(item.day_of_month || 1),
      category: item.category || '',
    })
    setEditRecModal(true)
  }

  const handleSaveBudget = async (e) => {
    e.preventDefault()
    const inc = Number(incomeForm)
    const sav = Number(savingsForm)
    if (Number.isNaN(inc) || inc < 0) { toast.error('Enter monthly income'); return }
    if (Number.isNaN(sav) || sav < 0) { toast.error('Enter savings target'); return }
    try {
      await saveBudget({ monthly_income: inc, savings_target: sav })
      toast.success('Budget updated!')
      setEditBudget(false)
    } catch (err) {
      console.error('saveBudget error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const handleAddRecurring = async (e) => {
    e.preventDefault()
    const amt = Number(recForm.amount)
    const dom = Number(recForm.day_of_month)
    if (!recForm.name?.trim()) { toast.error('Enter a name'); return }
    if (!recForm.amount || Number.isNaN(amt) || amt <= 0) { toast.error('Enter an amount'); return }
    if (!Number.isInteger(dom) || dom < 1 || dom > 31) { toast.error('Day of month must be 1-31'); return }
    try {
      await addRecurring({ name: recForm.name.trim(), amount: amt, day_of_month: dom, category: recForm.category || null })
      toast.success('Added!')
      setAddRecModal(false)
      setRecForm({ name: '', amount: '', day_of_month: '1', category: '' })
    } catch (err) {
      console.error('addRecurring error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const handleEditRecurring = async (e) => {
    e.preventDefault()
    if (!editingItem) return
    const amt = Number(recForm.amount)
    const dom = Number(recForm.day_of_month)
    if (!recForm.name?.trim()) { toast.error('Enter a name'); return }
    if (!recForm.amount || Number.isNaN(amt) || amt <= 0) { toast.error('Enter an amount'); return }
    if (!Number.isInteger(dom) || dom < 1 || dom > 31) { toast.error('Day of month must be 1-31'); return }
    try {
      await updateRecurring(editingItem.id, { name: recForm.name.trim(), amount: amt, day_of_month: dom, category: recForm.category || null })
      toast.success('Updated!')
      setEditRecModal(false)
      setEditingItem(null)
    } catch (err) {
      console.error('updateRecurring error:', err)
      toast.error(err?.message || 'Failed to save')
    }
  }

  const handleDeleteFromEdit = async () => {
    if (!editingItem) return
    try {
      await deleteRecurring(editingItem.id)
      toast.success('Deleted!')
      setEditRecModal(false)
      setEditingItem(null)
    } catch (err) {
      console.error('deleteRecurring error:', err)
      toast.error(err?.message || 'Failed to delete')
    }
  }

  // Group recurring by category (memoized — must run before any early return)
  const grouped = useMemo(
    () => (recurring || []).reduce((acc, r) => {
      const cat = r.category || 'other'
      if (!acc[cat]) acc[cat] = []
      acc[cat].push(r)
      return acc
    }, {}),
    [recurring]
  )

  if (loading) return <div className="page-container"><SkeletonLoader count={5} height="h-28" /></div>

  const pace = monthPace({ discretionary, spent: spentSoFar, today: new Date() })
  const over = canSpend < 0
  const openAdd = () => { setRecForm({ name: '', amount: '', day_of_month: '1', category: '' }); setAddRecModal(true) }

  return (
    <div className="page-container">
      <AppHeader
        caption="Wealth"
        title="Budget"
        right={<Button variant="secondary" size="md" onClick={openEditBudget}>Edit</Button>}
      />

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-6">
        {/* Spent so far — the month's spending money, with pace */}
        <ColorCard tone="paper" tilt={-0.6}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="nb-kicker text-muted">Spent so far</p>
            {pace.ready && <p className="text-[13px] font-semibold text-muted">day {pace.day} of {pace.daysInMonth}</p>}
          </div>
          <p className="nb-figure text-[52px] text-fg mt-1.5">
            <Amount value={spentSoFar} />
          </p>
          <p className="text-[15px] font-semibold text-fg-2 mt-1">of {formatCurrency(discretionary)} to spend this month</p>
          {discretionary > 0 && (
            <MarkerBar value={spentSoFar / discretionary} pace={pace.ready ? pace.paceRatio : undefined} tone="orange" height={18} className="mt-4" />
          )}
          <p className={`nb-hand text-[22px] mt-2.5 ${over ? 'text-accent' : 'text-pen'}`}>
            {discretionary > 0
              ? over
                ? `over by ${formatCurrency(-canSpend)}, ease off a little`
                : `${formatCurrency(canSpend)} left${pace.ready ? ` · about ${money0(pace.perDay)} a day` : ''}`
              : 'add your income to see what you can spend'}
          </p>

          <button
            type="button"
            onClick={() => setCashFlowOpen(o => !o)}
            aria-expanded={cashFlowOpen}
            className="mt-3 min-h-11 -mb-2 flex items-center gap-2 text-[14px] font-bold text-accent"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
              className="motion-safe:transition-transform" style={{ transform: cashFlowOpen ? 'rotate(90deg)' : 'none' }}>
              <path d="M9 18l6-6-6-6" />
            </svg>
            How it's worked out
          </button>
          {cashFlowOpen && (
            <div className="mt-2 pt-1 border-t border-dashed border-pen-soft text-[15px]">
              <FlowRow label="Monthly income" value={formatCurrency(monthlyIncome)} tone="text-sage" />
              <FlowRow label="Bills & recurring" value={`−${formatCurrency(totalRecurring)}`} />
              <FlowRow label="Savings" value={`−${formatCurrency(savingsTarget)}`} />
              <FlowRow label="To spend this month" value={formatCurrency(discretionary)} bold />
              <FlowRow label="Spent so far" value={`−${formatCurrency(spentSoFar)}`} tone="text-accent" />
            </div>
          )}
        </ColorCard>

        {/* Savings goal — moved here from the old Goals page (§5). */}
        <SavingsGoalCard />
      </div>

      <BudgetCategories discretionary={discretionary} expenses={expenses} pace={pace} />

      {/* Recurring */}
      <section className="flex flex-col">
        <SectionHeader title="Bills & recurring" action={{ label: '+ Add', onClick: openAdd }} />
        <p className="text-[13.5px] text-muted mt-1.5">{formatCurrency(totalRecurring)} a month, taken out before your spending money</p>

        {recurring.length === 0 ? (
          <div className="py-6 text-center">
            <p className="nb-hand text-[26px]">no bills yet</p>
            <p className="text-[14.5px] text-muted mt-1 mb-4 max-w-[34ch] mx-auto">Add rent, subscriptions and bills so they come off before your spending money.</p>
            <Button size="md" onClick={openAdd}>Add a bill</Button>
          </div>
        ) : (
          <Group className="mt-1">
            {Object.entries(grouped).map(([cat, items]) => {
              const isOpen = expandedCats[cat] ?? false
              const catTotal = items.reduce((s, r) => s + Number(r.amount), 0)
              const toggleCat = () => setExpandedCats(prev => ({ ...prev, [cat]: !prev[cat] }))
              const label = (RECURRING_CATS.find(([k]) => k === cat) || [cat, cat])[1]
              return (
                <div key={cat}>
                  <button type="button" onClick={toggleCat} aria-expanded={isOpen} className="w-full min-h-[52px] flex items-center justify-between gap-3 py-2.5 text-left">
                    <span className="flex items-center gap-2 min-w-0">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                        className="text-pen shrink-0 motion-safe:transition-transform" style={{ transform: isOpen ? 'rotate(90deg)' : 'none' }}>
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                      <span className="text-[16px] font-semibold text-fg truncate">{label}</span>
                      <span className="text-[13.5px] text-muted">{items.length}</span>
                    </span>
                    <span className="text-[16px] font-bold text-fg tabular-nums shrink-0">{formatCurrency(catTotal)}</span>
                  </button>
                  {isOpen && (
                    <div className="ml-6 mb-2 border-l-2 border-dashed border-pen-soft pl-3">
                      {items.map(r => (
                        <button key={r.id} type="button" onClick={() => openEditRecurring(r)} className="w-full min-h-[48px] flex items-center justify-between gap-3 py-2 text-left">
                          <span className="min-w-0">
                            <span className="nb-hand text-[22px] block truncate">{r.name}</span>
                            <span className="text-[13px] text-muted">on the {r.day_of_month}{ordinal(r.day_of_month)}</span>
                          </span>
                          <span className="text-[15px] font-bold text-fg tabular-nums shrink-0">{formatCurrency(r.amount)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </Group>
        )}
      </section>

      {/* Edit budget */}
      <BottomSheet open={editBudget} onClose={() => setEditBudget(false)} title="Your month">
        <form onSubmit={handleSaveBudget} className="flex flex-col gap-5">
          <Field label="Monthly income" id="bud-income">
            <input id="bud-income" type="number" inputMode="decimal" step="0.01" value={incomeForm} onChange={e => setIncomeForm(e.target.value)} className={LINE_INPUT} required />
          </Field>
          <Field label="Put aside for savings" id="bud-savings">
            <input id="bud-savings" type="number" inputMode="decimal" step="0.01" value={savingsForm} onChange={e => setSavingsForm(e.target.value)} className={LINE_INPUT} required />
          </Field>
          <Button type="submit" full>Save</Button>
        </form>
      </BottomSheet>

      {/* Add recurring */}
      <BottomSheet open={addRecModal} onClose={() => setAddRecModal(false)} title="Add a bill">
        <form onSubmit={handleAddRecurring} className="flex flex-col gap-5">
          <RecurringFields form={recForm} setForm={setRecForm} idPrefix="add" />
          <Button type="submit" full>Add</Button>
        </form>
      </BottomSheet>

      {/* Edit recurring */}
      <BottomSheet open={editRecModal} onClose={() => { setEditRecModal(false); setEditingItem(null) }} title="Edit bill">
        <form onSubmit={handleEditRecurring} className="flex flex-col gap-5">
          <RecurringFields form={recForm} setForm={setRecForm} idPrefix="edit" />
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1 !text-danger !border-danger" onClick={handleDeleteFromEdit}>Delete</Button>
            <Button type="submit" className="flex-1">Save changes</Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  )
}

function ordinal(n) {
  const v = Number(n) % 100
  if (v >= 11 && v <= 13) return 'th'
  return { 1: 'st', 2: 'nd', 3: 'rd' }[Number(n) % 10] || 'th'
}

function RecurringFields({ form, setForm, idPrefix }) {
  const id = k => `${idPrefix}-rec-${k}`
  return (
    <>
      <Field label="Name" id={id('name')}>
        <input id={id('name')} placeholder="e.g. Netflix" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={LINE_INPUT} required />
      </Field>
      <Field label="Amount a month" id={id('amount')}>
        <input id={id('amount')} placeholder="0.00" type="number" inputMode="decimal" step="0.01" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} className={LINE_INPUT} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Day of month" id={id('day')}>
          <input id={id('day')} type="number" inputMode="numeric" min="1" max="31" value={form.day_of_month} onChange={e => setForm(f => ({ ...f, day_of_month: e.target.value }))} className={LINE_INPUT} />
        </Field>
        <Field label="Kind" id={id('cat')}>
          <select id={id('cat')} value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} className={LINE_INPUT}>
            <option value="">None</option>
            {RECURRING_CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
    </>
  )
}

/* ─── Spending money by category ─── */
function BudgetCategories({ discretionary, expenses, pace }) {
  const [drillCategory, setDrillCategory] = useState(null)

  // Current-month, non-reimbursable expenses — shared filter with useExpenses
  // so tile totals and the grand total cannot drift.
  const monthExpenses = useMemo(() => {
    const now = new Date()
    return getMonthExpenses(expenses, now.getFullYear(), now.getMonth())
      .filter(isDiscretionary)
  }, [expenses])

  // Reconciliation is the single source of truth for the tile numbers.
  // It uses integer-cent math and normalizes legacy category names
  // (e.g. old "food" entries roll into the Eating Out tile).
  const reconciliation = useMemo(
    () => reconcileTotals(monthExpenses, { source: 'Budget.BudgetCategories' }),
    [monthExpenses]
  )
  const spentByCategory = reconciliation.byCategory

  // Surface mismatches in the UI, not just the console.
  useEffect(() => {
    if (reconciliation.mismatch) {
      toast.error(
        `Totals out of sync: grand ${formatCurrency(reconciliation.grandTotal)} ≠ Σ tiles ${formatCurrency(reconciliation.sumOfCategories)}`,
        { id: 'reconciliation-mismatch' }
      )
    }
  }, [reconciliation.mismatch, reconciliation.grandTotal, reconciliation.sumOfCategories])

  const drillItems = useMemo(() => {
    if (!drillCategory) return []
    return monthExpenses
      .filter(e => normalizeCategory(e.category) === drillCategory.category)
      .sort((a, b) => (a.date < b.date ? 1 : -1))
  }, [monthExpenses, drillCategory])

  const drillTotal = useMemo(
    () => drillItems.reduce((s, e) => s + Number(e.amount), 0),
    [drillItems]
  )

  return (
    <section className="flex flex-col">
      <SectionHeader title="By category" meta={`of ${formatCurrency(discretionary)}`} />

      <Group>
        {BUDGET_ALLOCATIONS.map(({ category, label, emoji, percent }) => {
          const allocated = discretionary * (percent / 100)
          const spent = spentByCategory[category] || 0
          const remaining = allocated - spent
          const isOver = remaining < 0

          return (
            <button
              key={category}
              type="button"
              onClick={() => setDrillCategory({ category, label, emoji })}
              aria-label={`${label}: ${formatCurrency(spent)} of ${formatCurrency(allocated)}${isOver ? `, over by ${formatCurrency(-remaining)}` : ''}. View this month's ${label} expenses.`}
              className="w-full text-left py-3.5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[16px] font-semibold text-fg truncate">{label}</span>
                  <span className="text-[13px] text-muted shrink-0">{percent}%</span>
                </span>
                <span className="text-[15px] shrink-0 tabular-nums whitespace-nowrap">
                  <span className={`font-bold ${isOver ? 'text-accent' : 'text-fg'}`}>{money0(spent)}</span>
                  <span className="text-muted"> of {money0(allocated)}</span>
                </span>
              </div>
              <MarkerBar value={allocated > 0 ? spent / allocated : 0} pace={pace?.ready ? pace.paceRatio : undefined} className="mt-2.5" />
              <p className={isOver ? 'nb-hand text-[20px] text-accent mt-1.5' : 'text-[13px] text-muted mt-1.5'}>
                {isOver ? `over by ${formatCurrency(-remaining)}` : `${formatCurrency(remaining)} left`}
              </p>
            </button>
          )
        })}
      </Group>

      <BottomSheet open={drillCategory !== null} onClose={() => setDrillCategory(null)} title={drillCategory ? drillCategory.label : ''}>
        <div className="text-center mb-4">
          <p className="nb-kicker text-muted">This month</p>
          <p className="nb-figure text-[44px] text-fg mt-1"><Amount value={drillTotal} /></p>
          <p className="text-[13.5px] text-muted mt-1">{drillItems.length} {drillItems.length === 1 ? 'expense' : 'expenses'}</p>
        </div>
        {drillItems.length === 0 ? (
          <p className="nb-hand text-[22px] text-muted text-center py-4">nothing here yet this month</p>
        ) : (
          <Group>
            {drillItems.map(e => (
              <div key={e.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block text-[15.5px] font-semibold text-fg truncate">{e.note || drillCategory.label}</span>
                  <span className="block text-[13px] text-muted mt-0.5">{formatDate(e.date)}</span>
                </span>
                <span className="text-[15.5px] font-bold text-fg tabular-nums shrink-0">{formatCurrency(e.amount)}</span>
              </div>
            ))}
          </Group>
        )}
      </BottomSheet>
    </section>
  )
}
