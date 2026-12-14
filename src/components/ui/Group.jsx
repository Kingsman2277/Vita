import { Children } from 'react'

// A grouped list: rows sit together on one raised card with hairlines
// between them (inset from the left edge), the way a settings or wallet
// screen groups related things. Pass rows as children; dividers are added
// here, so rows don't draw their own.
export default function Group({ children, inset = 44, className = '' }) {
  const rows = Children.toArray(children).filter(Boolean)
  return (
    <div className={`bg-card rounded-[20px] shadow-panel overflow-hidden ${className}`}>
      {rows.map((row, i) => (
        <div key={row.key ?? i} className="relative">
          {row}
          {i < rows.length - 1 && <div className="absolute bottom-0 right-0 h-px bg-divider" style={{ left: inset }} aria-hidden="true" />}
        </div>
      ))}
    </div>
  )
}
