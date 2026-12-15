import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AmountKeypad, BottomSheet, Button, HandBox, Scribble } from './ui'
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

function TypeTiles({ types, value, onChange }) {
  return (
    <div className="grid gap-2 mb-5" style={{ gridTemplateColumns: `repeat(${types.length}, minmax(0, 1fr))` }}>
      {types.map(t => {
        const active = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            onClick={() => onChange(t.value)}
            aria-pressed={active}
            className={`h-[66px] rounded-[14px] flex flex-col items-center justify-center gap-1 text-[14px] transition-colors ${
              active ? 'nb-outline text-white font-bold' : 'bg-card text-pen font-semibold border-[1.6px] border-pen'
            }`}
            style={active ? { background: t.value === 'expense' ? 'var(--nb-orange)' : 'var(--nb-sage)' } : undefined}
          >
            <t.icon className="w-6 h-6" />
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

function Field({ label, children }) {
  return (
    <label className="block mb-3">
      <span className="block wi-label mb-1.5">{label}</span>
      {children}
    </label>
  )
}

const inputClass = 'w-full bg-card border-[1.5px] border-pen-soft focus:border-pen outline-none rounded-[12px] px-3.5 text-fg min-h-[44px]'

function ExpenseForm({ onDone }) {
  const { addExpense } = useExpenses()
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('groceries')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(getToday())
  const [reimbursable, setReimbursable] = useState(false)
  const [saving, setSaving] = useState(false)

  const value = Number(amount) || 0

  const save = async () => {
    if (value <= 0) return toast.error('Enter an amount')
    setSaving(true)
    try {
      // `is_recurring` is the existing column name — it means "work
      // reimbursable", not a repeating expense (§6.2).
      await addExpense({ amount: value, category, note: note || null, date, is_recurring: reimbursable })
      toast.success('Expense logged')
      onDone()
    } catch (err) {
      toast.error(err.message || 'Could not save')
    }
    setSaving(false)
  }

  return (
    <>
      <p className="nb-figure text-[56px] text-fg">
        <span className="text-[34px] text-muted">$</span>{amount || '0'}
      </p>
      <Scribble width={170} className="mt-1 mb-5" />

      <div className="flex flex-wrap gap-2 mb-4">
        {EXPENSE_CATEGORIES.map(c => {
          const active = c.value === category
          return (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategory(c.value)}
              aria-pressed={active}
              className={`relative h-9 px-3 rounded-[12px] text-[13px] transition-colors border-[1.6px] border-pen ${
                active ? 'text-white font-bold' : 'bg-card text-pen font-semibold'
              }`}
              style={active ? { background: 'var(--nb-orange)', boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}
            >
              {/* Chips are 36px tall by design (§4.3); this stretches the
                  hit area to 44 without changing how they look. */}
              <span aria-hidden="true" className="absolute inset-x-0 -inset-y-1" />
              {c.emoji} {c.label}
            </button>
          )
        })}
      </div>

      <Field label="Note">
        <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" />
      </Field>
      <Field label="Date">
        <input type="date" className={inputClass} value={date} onChange={e => setDate(e.target.value)} />
      </Field>

      <button
        type="button"
        onClick={() => setReimbursable(v => !v)}
        role="checkbox"
        aria-checked={reimbursable}
        className="w-full flex items-center gap-3 min-h-[44px] mb-4 text-left"
      >
        <HandBox checked={reimbursable} size={28} />
        <span className="text-[16px] font-semibold text-fg">Work reimbursable</span>
      </button>

      <AmountKeypad value={amount} onChange={setAmount} className="mb-4" />

      <Button full disabled={saving || value <= 0} onClick={save}>
        {saving ? 'Saving…' : `Save expense · ${formatCurrency(value)}`}
      </Button>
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
      <p className="nb-figure text-[56px] text-fg">
        {weight || '0'}<span className="text-[24px] text-muted ml-1.5 tracking-normal">lb</span>
      </p>
      <Scribble width={150} color="var(--nb-sage)" className="mt-1 mb-5" />

      <Field label="Date">
        <input type="date" className={inputClass} value={date} onChange={e => setDate(e.target.value)} />
      </Field>
      <Field label="Note">
        <input className={inputClass} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" />
      </Field>

      {/* One decimal: weights are logged to 0.1 lb. */}
      <AmountKeypad value={weight} onChange={setWeight} decimals={1} className="mb-4 mt-2" />

      <Button full disabled={saving || value <= 0} onClick={save}>
        {saving ? 'Saving…' : `Save weight · ${value || 0} lb`}
      </Button>
    </>
  )
}

function Shortcut({ icon: Icon, title, desc, cta, onGo }) {
  return (
    <div className="text-center py-6">
      <Icon className="w-9 h-9 mx-auto mb-2 text-pen" />
      <p className="nb-hand text-[28px]">{title}</p>
      <p className="text-sm text-muted mt-1.5 mb-6 mx-auto max-w-[32ch]">{desc}</p>
      <Button full onClick={onGo}>{cta}</Button>
    </div>
  )
}

export default function QuickAddSheet({ open, onClose, preferredType = null }) {
  const { hasFeature } = useFeatures()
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
    <BottomSheet open={open} onClose={onClose} title="Log something">
      {types.length > 1 && <TypeTiles types={types} value={type} onChange={pick} />}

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
    </BottomSheet>
  )
}
