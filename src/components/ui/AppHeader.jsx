import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Scribble } from './Notebook'

// Notebook page header (redesign D × C).
// - `caption` is the small handwritten line above the title (a date, a count).
// - `title` is the big handwritten title, underlined with an orange
//   scribble; `warm` is the personal part ("Morning, *Matteo*").
// - `avatarInitial` draws a pen-outlined initial on the right (the way
//   into your profile and settings); `onAvatar` makes it a button.
// - As the large title scrolls away, a compact paper bar settles in at
//   the top with the same title, so you always know where you are.
export default function AppHeader({ title, warm, caption, avatarInitial, onAvatar, right, className = '' }) {
  const titleRef = useRef(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const el = titleRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    // Only once the title has gone above the top edge, not while it is
    // still below the fold or settling in.
    const io = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting && entry.boundingClientRect.top < 0), {
      rootMargin: '-8px 0px 0px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const full = warm ? `${title} ${warm}` : title

  return (
    <>
      {/* Portalled: the page's settle-in animation styles its direct
          children, which would pin this bar visible and move it. */}
      {typeof document !== 'undefined' && createPortal(<div
        aria-hidden={!compact}
        className={`fixed inset-x-0 top-0 z-30 md:left-64 bg-bg border-b-2 border-pen motion-safe:transition-[opacity,transform] motion-safe:duration-200 ${
          compact ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        <p className="h-12 grid place-items-center nb-hand text-[26px] truncate px-16">{full}</p>
      </div>, document.body)}

      <header className={`flex items-start justify-between gap-3 ${className}`}>
        <div className="min-w-0">
          {caption && <p className="nb-hand text-[21px] font-medium mb-0.5">{caption}</p>}
          <h1 ref={titleRef} className={`nb-hand ${full.length > 12 ? 'text-[44px]' : 'text-[50px]'} leading-[1]`}>
            {title}
            {warm && <> {warm}</>}
          </h1>
          <Scribble width={full.length > 12 ? 220 : 150} className="mt-0.5" />
        </div>
        {right && <div className="shrink-0">{right}</div>}
        {!right && avatarInitial && (() => {
          const Tag = onAvatar ? 'button' : 'span'
          return (
            <Tag
              {...(onAvatar ? { type: 'button', onClick: onAvatar, 'aria-label': 'Profile and settings' } : { 'aria-hidden': true })}
              className="shrink-0 w-[44px] h-[44px] rounded-full grid place-items-center bg-card border-2 border-pen nb-hand text-[22px]"
              style={{ boxShadow: '2px 2px 0 var(--nb-pen)' }}
            >
              {avatarInitial.toUpperCase()}
            </Tag>
          )
        })()}
      </header>
    </>
  )
}
