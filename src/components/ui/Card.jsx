// Card: a sheet of paper laid on the page, edged in faint pen. Flat on
// purpose (pass raised for the one lifted panel on a screen); the colour
// cards that carry a screen's main figure are <ColorCard> in Notebook.jsx,
// and lists sit on the page's ruled lines rather than in boxes.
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
  const base = `bg-card rounded-[20px] border-[1.5px] border-pen-soft ${raised ? 'shadow-panel' : ''} ${pad} ${className}`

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
