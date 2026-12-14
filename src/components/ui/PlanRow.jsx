// One item in Today's plan (review: "switches are the wrong control for
// to-dos"). The whole row is a button that opens the action itself (log a
// meal, sort a charge, open today's session), and the round check on the
// right fills by itself once the data says it is done. A finished item dims
// and is struck through, so the list shows progress at a glance.
// Meant to sit inside <Group>, which draws the dividers.
export default function PlanRow({ dot, title, detail, done = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title}${detail ? `, ${detail}` : ''}${done ? ', done' : ''}`}
      className="w-full min-h-[64px] flex items-center gap-3.5 pl-[18px] pr-4 py-3 text-left active:bg-card-2/70"
    >
      <span
        className="w-2 h-2 shrink-0 rounded-full"
        style={{ background: dot, opacity: done ? 0.5 : 1 }}
        aria-hidden="true"
      />
      <span className={`min-w-0 flex-1 ${done ? 'opacity-55' : ''}`}>
        <span className={`block text-[16px] font-medium leading-snug text-fg ${done ? 'line-through decoration-muted' : ''}`}>{title}</span>
        {detail && <span className="block text-[14px] text-muted mt-0.5 truncate">{detail}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`w-6 h-6 shrink-0 rounded-full grid place-items-center border-[1.5px] motion-safe:transition-colors ${
          done ? 'bg-sage-fill border-sage-fill text-white' : 'border-line'
        }`}
      >
        {done && (
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
    </button>
  )
}
