// Section heading over a plain list (spec page 5): the title left, a quiet
// action or count right, one thin line under both. Actions are set in ink,
// not orange, so they never read as a warning.
export default function SectionHeader({ title, action, meta, className = '' }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 pb-2.5 border-b border-line ${className}`}>
      <h2 className="text-[22px] leading-tight font-semibold text-fg">{title}</h2>
      {!action && meta && <span className="shrink-0 text-[16px] text-muted">{meta}</span>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="min-h-11 -my-3 px-1 text-[16px] font-semibold text-fg underline decoration-line underline-offset-4"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
