// Section heading (redesign D × C): the title handwritten in pen, a quiet
// count or an orange action on the right. Over a bare list it keeps the
// list's ruled line under it.
export default function SectionHeader({ title, action, meta, plain = false, className = '' }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${plain ? 'mb-1' : 'pb-1 border-b border-divider'} ${className}`}>
      <h2 className="nb-hand text-[28px]">{title}</h2>
      {!action && meta && <span className="shrink-0 text-[14px] text-muted">{meta}</span>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="min-h-11 -my-3 px-1 text-[15px] font-bold text-accent"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
