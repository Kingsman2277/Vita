import { HandBox } from './Notebook'

// One item in Today's list (redesign D × C): a hand-drawn checkbox, the
// item printed beside it. The whole row is a button that opens the action
// itself (log a meal, sort a charge, open today's session), and the box
// ticks itself once the data says it is done; a finished item is struck
// through in pen. `value` is an optional printed figure on the right.
// Meant to sit inside <Group>, which draws the ruled lines.
export default function PlanRow({ dot, title, detail, value, done = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title}${detail ? `, ${detail}` : ''}${done ? ', done' : ''}`}
      className="w-full min-h-[60px] flex items-center gap-3 py-2.5 text-left active:bg-card-2/60"
    >
      <HandBox checked={done} />
      <span className="min-w-0 flex-1">
        <span className={`block text-[16px] font-semibold leading-snug ${done ? 'text-muted line-through decoration-pen/70' : 'text-fg'}`}>{title}</span>
        {detail && <span className="block text-[13px] text-muted mt-0.5 truncate">{detail}</span>}
      </span>
      {value && <span className="shrink-0 text-[15px] font-bold tabular-nums text-muted">{value}</span>}
    </button>
  )
}
