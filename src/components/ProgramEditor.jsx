import { useState, useMemo, useId } from 'react'
import toast from 'react-hot-toast'
import { BottomSheet as Modal, Button, Group } from './ui'

// Muscle groups, written out in words beside each exercise (the old
// colour dots said the same thing in colour alone).
const MUSCLE_OPTIONS = [
  { key: 'cardio', label: 'Cardio' },
  { key: 'legs',   label: 'Legs' },
  { key: 'push',   label: 'Push' },
  { key: 'pull',   label: 'Pull' },
  { key: 'arms',   label: 'Arms' },
]

const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

const DOW_LABELS = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' }
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

/**
 * Modal for editing the user's per-day workout program. Day tabs
 * across the top, exercises listed below, add/edit/delete per row,
 * plus reset/clear actions at the bottom. All mutations go through
 * the `actions` prop so the parent owns the data fetch.
 */
export default function ProgramEditor({
  open, onClose,
  templates,
  actions, // { addProgramExercise, updateProgramExercise, deleteProgramExercise, clearProgram, clearProgramForDay }
}) {
  const [activeDay, setActiveDay] = useState(1)
  const [editingId, setEditingId] = useState(null) // template id being edited (or 'new')
  const [busy, setBusy] = useState(false)

  const dayExercises = useMemo(
    () => templates
      .filter(t => t.day_of_week === activeDay)
      .sort((a, b) => a.exercise_order - b.exercise_order),
    [templates, activeDay]
  )

  const handleDelete = async (template) => {
    if (!confirm(`Delete "${template.exercise_name}" from ${DOW_LABELS[activeDay]}?`)) return
    setBusy(true)
    try {
      await actions.deleteProgramExercise(template.id)
      toast.success('Exercise removed')
    } catch (err) {
      toast.error(err.message || 'Could not delete')
    }
    setBusy(false)
  }

  const handleClearDay = async () => {
    if (dayExercises.length === 0) return
    if (!confirm(`Delete ALL ${dayExercises.length} exercises from ${DOW_LABELS[activeDay]}? You can add new ones after, or reset to defaults.`)) return
    setBusy(true)
    try {
      await actions.clearProgramForDay(activeDay)
      toast.success(`${DOW_LABELS[activeDay]} cleared`)
      setEditingId(null)
    } catch (err) {
      toast.error(err.message || 'Could not clear day')
    }
    setBusy(false)
  }

  const handleClear = async () => {
    if (!confirm("Clear ALL exercises across every day? You'll start from a blank slate — add exercises one at a time, or hit Reset to restore the default program.")) return
    setBusy(true)
    try {
      await actions.clearProgram()
      toast.success('Program cleared')
      setEditingId(null)
    } catch (err) {
      toast.error(err.message || 'Could not clear')
    }
    setBusy(false)
  }

  const countFor = d => templates.filter(t => t.day_of_week === d).length

  const renderForm = (t) => (
    <ExerciseForm
      key={t ? t.id : 'new'}
      initial={t}
      busy={busy}
      onCancel={() => setEditingId(null)}
      onSave={async (fields) => {
        setBusy(true)
        try {
          if (t) {
            await actions.updateProgramExercise(t.id, fields)
            toast.success('Saved')
          } else {
            await actions.addProgramExercise(activeDay, fields)
            toast.success('Exercise added')
          }
          setEditingId(null)
        } catch (err) {
          toast.error(err.message || (t ? 'Could not save' : 'Could not add'))
        }
        setBusy(false)
      }}
    />
  )

  return (
    <Modal open={open} onClose={onClose} title="Your program">
      {/* Day tabs: the open day is filled sage (health); the small
          printed count says how many exercises each day holds. */}
      <div className="grid grid-cols-7 gap-1 mb-5" role="tablist" aria-label="Day of the week">
        {ALL_DAYS.map(d => {
          const isActive = activeDay === d
          const n = countFor(d)
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`${DOW_LABELS[d]}, ${n ? `${n} exercise${n === 1 ? '' : 's'}` : 'rest day'}`}
              onClick={() => { setActiveDay(d); setEditingId(null) }}
              className={`min-w-0 h-[52px] rounded-[10px] border-[1.6px] flex flex-col items-center justify-center leading-none ${
                isActive ? 'border-pen text-white' : 'border-pen-soft bg-card text-pen'
              }`}
              style={isActive ? { background: 'var(--nb-sage)', boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}
            >
              <span className="text-[13px] font-bold">{DOW_LABELS[d]}</span>
              <span className={`text-[12px] font-semibold tabular-nums mt-1 ${isActive ? 'opacity-90' : 'text-muted'}`}>{n || '–'}</span>
            </button>
          )
        })}
      </div>

      {/* Exercise list, on the ruled lines */}
      <div className="mb-4">
        {dayExercises.length === 0 && editingId !== 'new' && (
          <p className="nb-hand text-[22px] font-semibold text-pen-2 py-3">
            Nothing on {DOW_LABELS[activeDay]} yet. Add one below.
          </p>
        )}

        {dayExercises.length > 0 && (
          <Group className="border-t border-divider">
            {dayExercises.map(t => {
              if (editingId === t.id) return <div key={t.id} className="py-3">{renderForm(t)}</div>
              const muscle = MUSCLE_OPTIONS.find(m => m.key === t.muscle_group)?.label
              return (
                <div key={t.id} className="flex items-center gap-1 py-2.5 min-h-[60px]">
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-semibold text-fg leading-snug">{t.exercise_name}</p>
                    <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                      {t.sets_reps}{muscle ? ` · ${muscle}` : ''}
                    </p>
                    {t.cue && <p className="nb-hand text-[18px] font-semibold mt-0.5 truncate">{t.cue}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingId(t.id)}
                    aria-label={`Edit ${t.exercise_name}`}
                    className="shrink-0 min-h-11 px-2.5 text-[15px] font-bold text-pen"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t)}
                    aria-label={`Delete ${t.exercise_name}`}
                    disabled={busy}
                    className="shrink-0 w-11 h-11 grid place-items-center text-danger disabled:opacity-50"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
              )
            })}
          </Group>
        )}

        {editingId === 'new' && <div className="pt-3">{renderForm(null)}</div>}
      </div>

      {editingId !== 'new' && (
        <div className="flex flex-col gap-2 mb-5">
          <Button variant="secondary" size="md" full onClick={() => setEditingId('new')}>
            + Add exercise to {DOW_LABELS[activeDay]}
          </Button>
          {dayExercises.length > 0 && (
            <button
              type="button"
              onClick={handleClearDay}
              disabled={busy}
              className="w-full min-h-[44px] text-[14px] font-bold text-danger disabled:opacity-50"
            >
              Delete all from {DOW_LABELS[activeDay]}
            </button>
          )}
        </div>
      )}

      {/* Footer actions */}
      <div className="pt-3 border-t border-divider">
        <button
          type="button"
          onClick={handleClear}
          disabled={busy}
          className="w-full min-h-[44px] text-[14px] font-bold text-danger disabled:opacity-50"
        >
          Clear all days
        </button>
        <p className="text-[13px] text-muted text-center mt-1">
          Wipes every day blank. Past workout history (completed exercises) stays put.
        </p>
      </div>
    </Modal>
  )
}

function ExerciseForm({ initial, busy, onSave, onCancel }) {
  const [form, setForm] = useState({
    exercise_name: initial?.exercise_name || '',
    sets_reps: initial?.sets_reps || '3 x 10',
    cue: initial?.cue || '',
    muscle_group: initial?.muscle_group || 'arms',
  })
  const submit = (e) => {
    e.preventDefault()
    if (!form.exercise_name.trim()) {
      toast.error('Name is required')
      return
    }
    onSave(form)
  }
  const id = useId()
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 p-4 rounded-[16px] bg-card border-[1.6px] border-pen"
      style={{ boxShadow: '3px 3px 0 var(--nb-pen)' }}
    >
      <p className="nb-hand text-[24px]">{initial ? 'Edit exercise' : 'New exercise'}</p>
      <div>
        <label htmlFor={`${id}-name`} className="wi-label">Exercise name</label>
        <input
          id={`${id}-name`}
          autoFocus
          value={form.exercise_name}
          onChange={e => setForm(f => ({ ...f, exercise_name: e.target.value }))}
          className={LINE_INPUT}
          placeholder="e.g. Leg Press"
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <label htmlFor={`${id}-sets`} className="wi-label">Sets / Reps</label>
          <input
            id={`${id}-sets`}
            value={form.sets_reps}
            onChange={e => setForm(f => ({ ...f, sets_reps: e.target.value }))}
            className={LINE_INPUT}
            placeholder="3 x 12"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${id}-muscle`} className="wi-label">Muscle group</label>
          <select
            id={`${id}-muscle`}
            value={form.muscle_group}
            onChange={e => setForm(f => ({ ...f, muscle_group: e.target.value }))}
            className={LINE_INPUT}
          >
            {MUSCLE_OPTIONS.map(m => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-cue`} className="wi-label">Form cue (optional)</label>
        <input
          id={`${id}-cue`}
          value={form.cue}
          onChange={e => setForm(f => ({ ...f, cue: e.target.value }))}
          className={LINE_INPUT}
          placeholder="e.g. Control the negative — 3 seconds down"
        />
      </div>
      <div className="flex gap-2 mt-1">
        <Button variant="secondary" size="md" full onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="md" full disabled={busy}>
          {busy ? 'Saving…' : (initial ? 'Save changes' : 'Add exercise')}
        </Button>
      </div>
    </form>
  )
}
