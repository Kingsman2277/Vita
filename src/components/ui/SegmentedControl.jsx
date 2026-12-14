// Warm Instrument segmented tabs (spec page 5): the selected tab is a raised
// cream thumb that slides with a slight spring, so the control reads as one
// physical object. Segments share the width equally, so the thumb's
// position is just its index — no measuring, no layout thrash.
export default function SegmentedControl({ options = [], value, onChange, className = '' }) {
  // Five tabs on a phone don't fit at full size; tighten rather than overflow.
  const dense = options.length > 4
  const n = Math.max(1, options.length)
  const index = Math.max(0, options.findIndex(o => o.value === value))

  return (
    <div className={`relative flex bg-seg-track rounded-[18px] p-1 ${className}`} role="tablist">
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 rounded-[14px] bg-card shadow-panel motion-safe:transition-transform motion-safe:duration-300"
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
            } ${active ? 'text-fg font-semibold' : 'text-muted'}`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
