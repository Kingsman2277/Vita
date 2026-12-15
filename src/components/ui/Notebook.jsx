// Notebook pieces (redesign D × C): the hand-drawn bits that every screen
// shares. Words in pen, numbers printed; see the NOTEBOOK notes in app.css.

// The wobbly orange underline under a page title.
export function Scribble({ width = 160, color = 'var(--wi-orange-fill)', className = '' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 260 14" preserveAspectRatio="none" className={`block ${className}`} style={{ width, height: 12 }}>
      <path className="nb-draw" d="M2 9 C 60 3, 120 12, 180 6 S 240 8, 258 4" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

// A hand-drawn checkbox; the tick draws itself in when it becomes done.
export function HandBox({ checked = false, size = 26, color = 'var(--nb-pen)' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="shrink-0" style={{ width: size, height: size }}>
      <path d="M3.5 4.2 Q12 3.2 20.6 4 Q21.3 12 20.4 20.3 Q12 21.2 3.8 20.5 Q3 12 3.5 4.2Z" fill="none" stroke={color} strokeWidth="1.6" />
      {checked && <path className="nb-draw" d="M5 13 L10 18 L20 4" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

// A strip of tape holding a card onto the page.
export function Tape({ x = '50%', tilt = -3 }) {
  return <i aria-hidden="true" className="nb-tape" style={{ '--tape-x': x, '--tape-tilt': `${tilt}deg` }} />
}

// A colour card taped onto the page. tone: orange | sage | mustard | black | paper.
export function ColorCard({ tone = 'orange', tilt = 0, tape = true, tapeX, tapeTilt, as: As = 'div', className = '', style, children, ...rest }) {
  return (
    <As className={`nb-card nb-card-${tone} ${As === 'button' ? 'w-full text-left' : ''} ${className}`} style={{ '--tilt': `${tilt}deg`, ...style }} {...rest}>
      {tape && <Tape x={tapeX} tilt={tapeTilt} />}
      {children}
    </As>
  )
}

// A sticky note. tone: yellow | pink.
export function Sticky({ tone = 'yellow', tilt = -2, as: As = 'div', className = '', children, ...rest }) {
  return (
    <As className={`nb-sticky ${tone === 'pink' ? 'nb-sticky-pink' : ''} ${As === 'button' ? 'text-left' : ''} ${className}`} style={{ '--tilt': `${tilt}deg` }} {...rest}>
      {children}
    </As>
  )
}

// A line drawn in pen through `points` ([0..1] x, [0..1] y, y up), with an
// optional dashed pace line from (0,0) to (1,1) and a dot on the last point.
export function DrawnLine({ points = [], pace = true, color = 'currentColor', width = 170, height = 90, className = '', style }) {
  const pad = 6
  const px = x => pad + x * (width - pad * 2)
  const py = y => height - pad - y * (height - pad * 2)
  const d = points.map((p, i) => `${i ? 'L' : 'M'} ${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className={className} style={style}>
      {pace && <path d={`M ${px(0)} ${py(0)} L ${px(1)} ${py(1)}`} fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="5 6" opacity="0.6" />}
      {points.length > 1 && <path className="nb-draw" d={d} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
      {last && <circle cx={px(last[0])} cy={py(last[1])} r="5" fill={color} />}
    </svg>
  )
}

// A highlighter stroke for amounts against a limit: a dashed pen outline
// for the whole, the marker fill for what is used, and an optional pen
// tick at `pace` (0..1). Over the limit, the fill turns orange and stops
// at the end. tone: mustard | orange | sage.
const MARKER = {
  mustard: 'rgb(226 180 69 / 0.62)',
  orange: 'rgb(217 98 43 / 0.75)',
  sage: 'var(--nb-marker-sage)', // brighter at night, see app.css
  gold: 'rgb(226 180 69 / 0.95)', // mustard that holds up on the black card
}
export function MarkerBar({ value = 0, pace, tone = 'mustard', height = 14, className = '' }) {
  const over = value > 1
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div
      aria-hidden="true"
      className={`relative rounded-[4px] border-[1.4px] border-dashed border-pen-soft ${className}`}
      style={{ height }}
    >
      <i
        className="wi-fill-x absolute inset-y-0 left-0 rounded-[3px_6px_4px_2px]"
        style={{ width: `${pct}%`, background: MARKER[over ? 'orange' : tone], transform: 'skewX(-6deg)' }}
      />
      {pace != null && (
        <i className="absolute -top-1 -bottom-1 w-[2px] rounded-[1px] bg-pen" style={{ left: `${Math.max(0, Math.min(1, pace)) * 100}%` }} />
      )}
    </div>
  )
}

// A highlighter swipe behind a word or two ("Alert to sort").
// On the dark page the pen is light, so the swipe is fainter there
// (--nb-highlight) or it reads as a strike-through.
export function Highlight({ tone = 'mustard', children }) {
  const c = tone === 'mustard' ? 'var(--nb-highlight)' : MARKER[tone] || tone
  return (
    <span style={{ background: `linear-gradient(transparent 52%, ${c} 52%, ${c} 92%, transparent 92%)`, padding: '0 2px' }}>
      {children}
    </span>
  )
}
