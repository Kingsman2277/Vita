import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AmountKeypad, BottomSheet, HandBox } from './ui'
import { useAuth } from '../hooks/useAuth'
import { useFeatures } from '../hooks/useFeatures'
import { useExpenses } from '../hooks/useExpenses'
import { useWeightLogs } from '../hooks/useWeightLogs'
import { EXPENSE_CATEGORIES, formatCurrency, getToday } from '../lib/helpers'
import { FoodIcon, ScaleIcon, WealthIcon, WorkoutIcon } from './NavIcons'

const LAST_TYPE_KEY = 'vita:quickadd:last-type'

// Expense and Weight are logged here. Food and Workout hand off to their
// own screens: the food form carries photo capture, AI analysis, servings
// and micronutrients, which belongs with that screen's rebuild in phase 5,
// and the data model has no free-form workout entry at all (§6.4).
const TYPES = [
  { value: 'expense', label: 'Expense', icon: WealthIcon,  feature: 'finance' },
  { value: 'food',    label: 'Food',    icon: FoodIcon,    feature: 'food' },
  { value: 'weight',  label: 'Weight',  icon: ScaleIcon,   feature: 'goals' },
  { value: 'workout', label: 'Workout', icon: WorkoutIcon, feature: 'workout' },
]

// The + opens on what the current screen is about; elsewhere it reopens on
// whatever was logged last (review: "the + button doesn't say what it adds").
function typeForPath(pathname) {
  if (pathname.startsWith('/money')) return 'expense'
  if (pathname.startsWith('/body/food')) return 'food'
  if (pathname.startsWith('/body/progress')) return 'weight'
  if (pathname.startsWith('/body')) return 'workout'
  return null
}

// What kind of slip: four stamps across the top of the receipt.
function TypeTiles({ types, value, onChange }) {
  return (
    <div className="grid gap-2 mb-1" style={{ gridTemplateColumns: `repeat(${types.length}, minmax(0, 1fr))` }}>
      {types.map(t => {
        const active = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            onClick={() => onChange(t.value)}
            aria-pressed={active}
            className="rc-chip h-[54px] flex flex-col items-center justify-center gap-0.5 !px-1 text-[12px] uppercase tracking-[0.04em]"
          >
            <t.icon className="w-5 h-5" />
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

// One printed line of the slip: a label, then the value on a dotted line.
function Field({ label, children }) {
  return (
    <label className="flex items-center gap-3 mb-1.5">
      <span className="rc-label w-[52px] shrink-0">{label}</span>
      <span className="flex-1 min-w-0">{children}</span>
    </label>
  )
}

const inputClass = 'rc-field'

// The bottom of every slip: the total, printed big, and the till's sign-off.
function Total({ label = 'Total', children }) {
  return (
    <>
      <div className="rc-rule mt-3 mb-2.5" aria-hidden="true" />
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <span className="text-[15px] font-bold tracking-[0.12em] uppercase">{label}</span>
        <span className="text-[38px] leading-none font-bold tracking-[-0.02em]">{children}</span>
      </div>
    </>
  )
}

function SaveButton({ disabled, onClick, children }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full h-[54px] rounded-[8px] bg-[var(--rc-ink)] text-[var(--rc-paper)] text-[15px] font-bold tracking-[0.08em] uppercase disabled:opacity-40"
    >
      {children}
    </button>
  )
}

function ExpenseForm({ onDone }) {
  const { addExpense } = useExpenses()
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('groceries')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(getToday())
  const [reimbursable, setReimbursable] = useState(false)
  const [paidWith, setPaidWith] = useState('debit')
  const [saving, setSaving] = useState(false)

  const value = Number(amount) || 0

  const save = async () => {
    if (value <= 0) return toast.error('Enter an amount')
    setSaving(true)
    try {
      // `is_recurring` is the existing column name — it means "work
      // reimbursable", not a repeating expense (§6.2).
      await addExpense({ amount: value, category, note: note || null, date, is_recurring: reimbursable, paid_with: paidWith })
      toast.success('Expense logged')
      onDone()
    } catch (err) {
      toast.error(err.message || 'Could not save')
    }
    setSaving(false)
  }

  const cat = EXPENSE_CATEGORIES.find(c => c.value === category)

  return (
    <>
      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Category">
        {EXPENSE_CATEGORIES.map(c => (
          <button
            key={c.value}
            type="button"
            onClick={() => setCategory(c.value)}
            aria-pressed={c.value === category}
            className="rc-chip"
          >
            {/* Chips are 36px tall; this stretches the hit area to 44. */}
            <span aria-hidden="true" className="absolute inset-x-0 -inset-y-1" />
            {c.label}
          </button>
        ))}
      </div>

      <Field label="Item">
        <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} placeholder="What was it?" />
      </Field>
      <Field label="Date">
        <input type="date" className={inputClass} value={date} onChange={e => setDate(e.target.value)} />
      </Field>

      {/* Visa buys come in from the bank on their own; this is mostly for
          debit and cash. A Visa one logged early is matched up later. */}
      <div className="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label="Paid with">
        <span className="text-[13px] font-bold uppercase tracking-[0.06em] mr-1">Paid with</span>
        {[['debit', 'Debit'], ['visa', 'Visa'], ['cash', 'Cash']].map(([v, label]) => (
          <button key={v} type="button" onClick={() => setPaidWith(v)} aria-pressed={paidWith === v} className="rc-chip">
            <span aria-hidden="true" className="absolute inset-x-0 -inset-y-1" />
            {label}
          </button>
        ))}
      </div>
      {paidWith === 'visa' && (
        <p className="text-[13px] mb-2 opacity-80">Visa buys come in from your bank by themselves. Vita matches this one up when it arrives.</p>
      )}

      <button
        type="button"
        onClick={() => setReimbursable(v => !v)}
        role="checkbox"
        aria-checked={reimbursable}
        className="w-full flex items-center gap-3 min-h-[44px] text-left"
      >
        <HandBox checked={reimbursable} size={26} color="var(--rc-ink)" />
        <span className="text-[14px] font-bold uppercase tracking-[0.06em]">Work · claim it back</span>
      </button>

      <div className="rc-rule mt-3 mb-2" aria-hidden="true" />
      <div className="flex justify-between gap-3 text-[14px]">
        <span className="truncate uppercase">{note || cat?.label || 'Expense'}</span>
        <span className="shrink-0">{formatCurrency(value)}</span>
      </div>
      {reimbursable && (
        <div className="flex justify-between gap-3 text-[14px] opacity-70">
          <span>WORK, OWED BACK</span><span>{formatCurrency(value)}</span>
        </div>
      )}

      <Total>{formatCurrency(value)}</Total>

      <AmountKeypad receipt value={amount} onChange={setAmount} className="mb-4" />

      <SaveButton disabled={saving || value <= 0} onClick={save}>
        {saving ? 'Printing…' : `Save · ${formatCurrency(value)}`}
      </SaveButton>
    </>
  )
}

function WeightForm({ onDone }) {
  const { saveEntry } = useWeightLogs()
  const [weight, setWeight] = useState('')
  const [date, setDate] = useState(getToday())
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const value = Number(weight) || 0

  const save = async () => {
    if (value <= 0) return toast.error('Enter a weight')
    setSaving(true)
    try {
      await saveEntry({ date, weight: value, note: note || null })
      toast.success('Weight logged')
      onDone()
    } catch (err) {
      toast.error(err.message || 'Could not save')
    }
    setSaving(false)
  }

  return (
    <>
      <Field label="Date">
        <input type="date" className={inputClass} value={date} onChange={e => setDate(e.target.value)} />
      </Field>
      <Field label="Note">
        <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" />
      </Field>

      <Total label="Weight">{weight || '0'}<span className="text-[18px] ml-1.5 tracking-normal">lb</span></Total>

      {/* One decimal: weights are logged to 0.1 lb. */}
      <AmountKeypad receipt value={weight} onChange={setWeight} decimals={1} className="mb-4" />

      <SaveButton disabled={saving || value <= 0} onClick={save}>
        {saving ? 'Printing…' : `Save · ${value || 0} lb`}
      </SaveButton>
    </>
  )
}

function Shortcut({ icon: Icon, title, desc, cta, onGo }) {
  return (
    <div className="text-center py-4">
      <Icon className="w-8 h-8 mx-auto mb-2" />
      <p className="text-[16px] font-bold uppercase tracking-[0.08em]">{title}</p>
      <p className="text-[13px] opacity-75 mt-1.5 mb-5 mx-auto max-w-[30ch]">{desc}</p>
      <SaveButton onClick={onGo}>{cta}</SaveButton>
    </div>
  )
}

// A barcode and the till's sign-off at the foot of the slip. The bars are
// fixed (drawn from the letters of the name), so it doesn't flicker.
function SignOff({ name }) {
  const seed = (name || 'vita').split('').map(c => c.charCodeAt(0))
  const bars = Array.from({ length: 46 }, (_, i) => 1 + ((seed[i % seed.length] * (i + 3)) % 3))
  let x = 0
  return (
    <div className="text-center mt-5" aria-hidden="true">
      <svg viewBox="0 0 200 34" className="w-[200px] h-[34px] mx-auto">
        {bars.map((w, i) => {
          const rect = i % 2 === 0 ? <rect key={i} x={x} y="0" width={w} height="34" fill="currentColor" /> : null
          x += w + 1
          return rect
        })}
      </svg>
      <p className="text-[11px] tracking-[0.14em] uppercase mt-2 opacity-70">Thank you{name ? `, ${name}` : ''} · come again</p>
    </div>
  )
}

function receiptDate(d = new Date()) {
  const day = d.toLocaleDateString('en-CA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '')
  const time = d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }).replace(/\./g, '').toUpperCase()
  return `${day} · ${time}`
}

export default function QuickAddSheet({ open, onClose, preferredType = null }) {
  const { hasFeature } = useFeatures()
  const { username } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const types = TYPES.filter(t => hasFeature(t.feature))
  const [type, setType] = useState(null)

  // Reopen on whatever was used last, as long as it is still enabled.
  useEffect(() => {
    if (!open || types.length === 0) return
    setType(current => {
      if (preferredType && types.some(t => t.value === preferredType)) return preferredType
      const here = typeForPath(pathname)
      if (here && types.some(t => t.value === here)) return here
      if (current && types.some(t => t.value === current)) return current
      let remembered = null
      try { remembered = localStorage.getItem(LAST_TYPE_KEY) } catch { /* private mode */ }
      return types.some(t => t.value === remembered) ? remembered : types[0].value
    })
  }, [open, types, pathname, preferredType])

  const pick = (value) => {
    setType(value)
    try { localStorage.setItem(LAST_TYPE_KEY, value) } catch { /* private mode */ }
  }

  const goTo = (path) => { onClose(); navigate(path) }

  if (types.length === 0) return null

  return (
    <BottomSheet open={open} onClose={onClose} title="Log something" variant="receipt" receiptHead={receiptDate()}>
      {types.length > 1 && <TypeTiles types={types} value={type} onChange={pick} />}
      {types.length > 1 && <div className="rc-rule my-3" aria-hidden="true" />}

      {type === 'expense' && <ExpenseForm onDone={onClose} />}
      {type === 'weight' && <WeightForm onDone={onClose} />}
      {type === 'food' && (
        <Shortcut
          icon={FoodIcon} title="Log food"
          desc="Photo, AI analyze and manual entry all live on the Food screen."
          cta="Open food log" onGo={() => goTo('/body/food')}
        />
      )}
      {type === 'workout' && (
        <Shortcut
          icon={WorkoutIcon} title="Today's session"
          desc="Workouts are logged by ticking off today's program checklist."
          cta="Open training" onGo={() => goTo('/body/training')}
        />
      )}
      <SignOff name={username ? username.charAt(0).toUpperCase() + username.slice(1) : ''} />
    </BottomSheet>
  )
}
