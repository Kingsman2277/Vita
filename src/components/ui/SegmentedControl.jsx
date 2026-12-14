export default function SegmentedControl({ options = [], value, onChange, className = '' }) {
  // Five tabs on a phone don't fit at 14px; tighten rather than overflow.
  const dense = options.length > 4
  return (
    <div className={`flex bg-seg-track rounded-[12px] p-1 ${className}`} role="tablist">
      {options.map(opt => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={`flex-1 min-w-0 h-10 rounded-[9px] grid place-items-center ${dense ? 'text-[13px] px-1' : 'text-sm'} font-semibold transition-colors duration-150 ${
              active ? 'bg-white-btn text-bg' : 'text-fg-2'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
