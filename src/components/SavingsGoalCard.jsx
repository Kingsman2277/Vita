import { useState } from 'react'
import toast from 'react-hot-toast'
import { BottomSheet, Button, ColorCard, MarkerBar } from './ui'
import { useGoals } from '../hooks/useGoals'
import { formatCurrency } from '../lib/helpers'
import { savingsName, savingsPlan } from '../lib/vision'

/**
 * The savings goal, moved out of the old Goals page and onto Budget
 * (docs/redesign §5, §6.2) — it is a money target, and Progress is now
 * body-only. Editing is limited to "saved so far", which is what the
 * Goals page offered.
 */
function Field({ label, children }) {
  return (
    <label className="block mb-3">
      <span className="wi-label block mb-1">{label}</span>
      {children}
    </label>
  )
}

export default function SavingsGoalCard() {
  const { financialGoal, saveGoal } = useGoals()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', saved_so_far: '', savings_target: '', timeline_months: '' })
  const [saving, setSaving] = useState(false)

  const data = financialGoal?.data || {}
  // Same plan Vision shows: months left run to the goal date.
  const plan = savingsPlan(data, financialGoal?.target_date)
  const target = plan?.target || 0
  const saved = plan?.saved || 0
  const monthsLeft = plan?.monthsLeft || 0
  const pct = (plan?.ratio || 0) * 100
  const perMonth = plan?.perMonth ?? null

  const openSheet = () => {
    setForm({
      name: typeof data.name === 'string' ? data.name : '',
      saved_so_far: saved ? String(saved) : '',
      savings_target: target ? String(target) : '',
      timeline_months: monthsLeft ? String(monthsLeft) : '',
    })
    setOpen(true)
  }

  const save = async () => {
    const nextTarget = Number(form.savings_target)
    const months = Number(form.timeline_months)
    const nextSaved = Number(form.saved_so_far) || 0

    if (!form.savings_target || Number.isNaN(nextTarget) || nextTarget <= 0) {
      return toast.error('Enter a savings target')
    }
    if (!form.timeline_months || !Number.isInteger(months) || months <= 0) {
      return toast.error('Enter a timeline in months')
    }
    if (nextSaved < 0) return toast.error('Saved so far cannot be negative')

    // Keep the stored target_date in step with the timeline, the way the
    // old Goals page did.
    const targetDate = new Date()
    targetDate.setMonth(targetDate.getMonth() + months)

    setSaving(true)
    try {
      await saveGoal({
        type: 'financial',
        data: { ...data, name: form.name.trim() || undefined, savings_target: nextTarget, timeline_months: months, saved_so_far: nextSaved },
        target_date: targetDate.toISOString().split('T')[0],
      })
      toast.success('Savings goal updated')
      setOpen(false)
    } catch (err) {
      console.error('saveGoal financial error:', err)
      toast.error(err?.message || 'Failed to save')
    }
    setSaving(false)
  }

  return (
    <>
      {/* The savings goal on the black card (redesign D × C). */}
      <ColorCard tone="black" tilt={0.9} tapeX="70%" tapeTilt={4}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="nb-kicker">{target > 0 ? savingsName(data) : 'Savings goal'}</p>
          <button type="button" onClick={openSheet} className="min-h-11 -my-3 px-1 text-[14px] font-bold underline underline-offset-2">
            {target > 0 ? 'Edit' : 'Set up'}
          </button>
        </div>

        {target <= 0 ? (
          <p className="nb-hand text-[22px] mt-2" style={{ color: 'inherit' }}>
            no savings goal yet. set a target and a timeline to watch it grow.
          </p>
        ) : (
          <>
            <p className="nb-figure text-[44px] mt-1.5">{formatCurrency(saved).replace(/\.00$/, '')}</p>
            <p className="text-[14px] font-semibold opacity-85 mt-1">saved of {formatCurrency(target).replace(/\.00$/, '')} · {Math.round(pct)}%</p>
            <MarkerBar value={saved / target} tone="gold" height={14} className="mt-3 !border-white/40" />
            {(perMonth != null || monthsLeft > 0) && (
              <p className="nb-hand text-[20px] mt-2.5" style={{ color: 'var(--nb-mustard)' }}>
                {perMonth != null && `${formatCurrency(perMonth)} a month`}
                {perMonth != null && monthsLeft > 0 && ' · '}
                {monthsLeft > 0 && `${monthsLeft} month${monthsLeft === 1 ? '' : 's'} to go`}
              </p>
            )}
          </>
        )}
      </ColorCard>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Savings goal">
        <Field label="What it's for">
          <input
            type="text" maxLength={40}
            value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            className="w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none" placeholder="Emergency fund"
          />
        </Field>
        <Field label="Target amount">
          <input
            type="number" inputMode="decimal" step="0.01"
            value={form.savings_target}
            onChange={e => setForm(f => ({ ...f, savings_target: e.target.value }))}
            className="w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none" placeholder="10000"
          />
        </Field>
        <Field label="Timeline (months)">
          <input
            type="number" inputMode="numeric" step="1"
            value={form.timeline_months}
            onChange={e => setForm(f => ({ ...f, timeline_months: e.target.value }))}
            className="w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none" placeholder="12"
          />
        </Field>
        <Field label="Saved so far">
          <input
            type="number" inputMode="decimal" step="0.01"
            value={form.saved_so_far}
            onChange={e => setForm(f => ({ ...f, saved_so_far: e.target.value }))}
            className="w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none" placeholder="0"
          />
        </Field>
        <Button full disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save goal'}
        </Button>
      </BottomSheet>
    </>
  )
}
