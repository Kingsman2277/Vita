// Every row is built the same (spec page 5): an optional colour dot or
// icon, title over a quiet detail line, one value on the right.
export default function ListRow({ icon, dot, title, meta, amount, onClick, divider = true, className = '' }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full flex items-center gap-3 py-3.5 text-left ${onClick ? 'rounded-[12px] active:bg-card-2/60' : ''} ${divider ? 'border-b border-divider last:border-b-0' : ''} ${className}`}
    >
      {dot && <span className="w-2.5 h-2.5 shrink-0 rounded-full self-start mt-[9px]" style={{ background: dot }} aria-hidden="true" />}
      {icon && (
        <span className="w-10 h-10 shrink-0 rounded-[12px] bg-card-2 grid place-items-center text-lg">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] text-fg truncate">{title}</span>
        {meta && <span className="flex items-center gap-1.5 mt-0.5 text-[15px] text-muted">{meta}</span>}
      </span>
      {amount != null && (
        <span className="shrink-0 text-[17px] font-semibold text-fg tabular-nums">{amount}</span>
      )}
    </Tag>
  )
}
