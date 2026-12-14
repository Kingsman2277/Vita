// Section heading (spec page 5): the title left, a quiet action or count
// right. Over a grouped card (`plain`) it stands on its own; over a bare
// list it keeps one thin line under it. Actions are ink, never orange, so
// they don't read as a warning.
export default function SectionHeader({ title, action, meta, plain = false, className = '' }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${plain ? 'px-1 mb-2.5' : 'pb-2.5 border-b border-line'} ${className}`}>
      <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.01em] text-fg">{title}</h2>
      {!action && meta && <span className="shrink-0 text-[15px] text-muted">{meta}</span>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="min-h-11 -my-3 px-1 text-[15px] font-medium text-fg underline decoration-line underline-offset-4"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
