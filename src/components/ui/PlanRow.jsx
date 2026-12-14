// One item in Today's plan (review: "switches are the wrong control for
// to-dos"). The whole row is a button that opens the action itself (log a
// meal, sort a charge, open today's session), and the round check on the
// right fills by itself once the data says it is done. A finished item dims
// and is struck through, so the list shows progress at a glance.
export default function PlanRow({ dot, title, detail, done = false, onClick, divider = true }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title}${detail ? `, ${detail}` : ''}${done ? ', done' : ''}`}
      className={`w-full flex items-center gap-3 py-3.5 text-left active:bg-card-2/60 ${
        divider ? 'border-b border-divider' : ''
      }`}
    >
      <span
        className="w-2.5 h-2.5 shrink-0 rounded-full self-start mt-[9px]"
        style={{ background: dot, opacity: done ? 0.6 : 1 }}
        aria-hidden="true"
      />
      <span className={`min-w-0 flex-1 ${done ? 'opacity-60' : ''}`}>
        <span className={`block text-[18px] leading-snug text-fg ${done ? 'line-through decoration-muted' : ''}`}>{title}</span>
        {detail && <span className="block text-[15px] text-muted mt-0.5">{detail}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`w-7 h-7 shrink-0 rounded-full grid place-items-center border-2 motion-safe:transition-colors ${
          done ? 'bg-sage-fill border-sage-fill text-white' : 'border-line'
        }`}
      >
        {done && (
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
    </button>
  )
}
