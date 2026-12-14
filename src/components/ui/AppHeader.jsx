import { useEffect, useRef, useState } from 'react'

// Warm Instrument page header (spec page 5).
// - `caption` is the small-caps line above the title (a date, a count).
// - `title` is the large serif title; `warm` is the one italic word that
//   makes it personal ("Your *money*", "Good morning, *Matteo*").
// - As the large title scrolls away, a frosted compact bar settles in at
//   the top with the same title, so you always know where you are.
export default function AppHeader({ title, warm, caption, avatarInitial, right, className = '' }) {
  const titleRef = useRef(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const el = titleRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), {
      rootMargin: '-8px 0px 0px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const full = warm ? `${title} ${warm}` : title

  return (
    <>
      <div
        aria-hidden={!compact}
        className={`fixed inset-x-0 top-0 z-30 md:left-64 bg-frost border-b border-line/60 motion-safe:transition-[opacity,transform] motion-safe:duration-200 ${
          compact ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          WebkitBackdropFilter: 'blur(14px) saturate(140%)',
          backdropFilter: 'blur(14px) saturate(140%)',
        }}
      >
        <p className="h-12 grid place-items-center text-[17px] font-semibold text-fg truncate px-16">{full}</p>
      </div>

      <header className={`flex items-start justify-between gap-3 ${className}`}>
        <div className="flex items-center gap-3 min-w-0">
          {avatarInitial && (
            <span
              className="w-[46px] h-[46px] shrink-0 rounded-full grid place-items-center text-xl font-semibold text-white"
              style={{ background: 'var(--wi-orange-fill)' }}
              aria-hidden="true"
            >
              {avatarInitial.toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            {caption && (
              <p className="text-[15px] font-semibold text-muted" style={{ fontVariantCaps: 'all-small-caps', letterSpacing: '0.03em' }}>
                {caption}
              </p>
            )}
            <h1 ref={titleRef} className="text-[34px] leading-[1.1] font-normal tracking-[-0.015em] text-fg">
              {title}
              {warm && <> <i className="italic">{warm}</i></>}
            </h1>
          </div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </header>
    </>
  )
}
