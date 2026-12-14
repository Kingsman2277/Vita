// Card: a flat cream surface with a 24px radius. Flat on purpose: Warm
// Instrument keeps one *raised* panel per screen (pass raised to get the
// shadow), and lists sit on the page with thin lines rather than in boxes.
export default function Card({
  children,
  as: As = 'div',
  onClick,
  padding = 'md',
  className = '',
  style,
  raised = false,
  ...rest
}) {
  const pad = padding === 'sm' ? 'px-4 py-3.5' : padding === 'lg' ? 'p-6' : 'p-5'
  const base = `bg-card rounded-card ${raised ? 'shadow-panel' : ''} ${pad} ${className}`

  // A clickable card is a real button, not a div with a handler — keyboard
  // users get it for free and screen readers announce it correctly.
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${base} w-full text-left transition-transform duration-150 active:scale-[0.985]`}
        style={style}
        {...rest}
      >
        {children}
      </button>
    )
  }

  return (
    <As className={base} style={style} {...rest}>
      {children}
    </As>
  )
}
