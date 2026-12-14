// Warm Instrument segmented tabs (spec page 5): the selected tab is a raised
// cream thumb that slides with a slight spring, so the control reads as one
// physical object. Segments share the width equally, so the thumb's
// position is just its index — no measuring, no layout thrash.
// Notebook divider tabs (redesign D × C): the sub-sections of Wealth and
// Health look like the index tabs on a notebook's dividers. The open one
// is filled with the area's colour and joins the pen line under the row.
const TAB_FILL = { orange: 'var(--nb-orange)', sage: 'var(--nb-sage)', pen: 'var(--nb-pen)' }

function DividerTabs({ options, value, onChange, tone = 'orange', className = '' }) {
  return (
    <div
      role="tablist"
      className={`flex gap-[3px] overflow-x-auto scrollbar-none border-b-2 border-pen pl-0.5 -mr-[18px] pr-[18px] ${className}`}
    >
      {options.map(opt => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={`shrink-0 min-h-11 -mb-[2px] rounded-t-[10px] border-[1.6px] border-b-0 border-pen text-[13px] whitespace-nowrap ${
              active ? 'relative z-[1] px-3.5 font-bold text-white' : 'px-2.5 font-semibold text-pen bg-card-2'
            }`}
            style={active ? { background: TAB_FILL[tone] || tone } : undefined}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export default function SegmentedControl({ options = [], value, onChange, className = '', variant = 'pill', tone }) {
  if (variant === 'dividers') return <DividerTabs options={options} value={value} onChange={onChange} tone={tone} className={className} />

  // Five tabs on a phone don't fit at full size; tighten rather than overflow.
  const dense = options.length > 4
  const n = Math.max(1, options.length)
  const index = Math.max(0, options.findIndex(o => o.value === value))

  return (
    <div className={`relative flex bg-seg-track rounded-[16px] p-1 border-[1.5px] border-pen-soft ${className}`} role="tablist">
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 rounded-[12px] bg-card border-[1.5px] border-pen motion-safe:transition-transform motion-safe:duration-300"
        style={{
          width: `calc((100% - 8px) / ${n})`,
          transform: `translateX(${index * 100}%)`,
          transitionTimingFunction: 'cubic-bezier(0.3, 1.25, 0.5, 1)',
        }}
      />
      {options.map(opt => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={`relative z-[1] flex-1 min-w-0 h-11 rounded-[14px] grid place-items-center truncate ${
              dense ? 'text-[14px] px-1' : 'text-[15px] px-2'
            } ${active ? 'text-pen font-bold' : 'text-muted font-medium'}`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
