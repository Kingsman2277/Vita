import { Children } from 'react'

// A ruled list (redesign D × C): rows sit straight on the notebook page,
// with the paper's blue ruled line between them and under the last one.
// Pass rows as children; the rules are drawn here, so rows don't draw
// their own. `inset` is kept for older callers and ignored.
export default function Group({ children, inset, className = '' }) {
  const rows = Children.toArray(children).filter(Boolean)
  return (
    <div className={className}>
      {rows.map((row, i) => (
        <div key={row.key ?? i} className="border-b border-divider">
          {row}
        </div>
      ))}
    </div>
  )
}
