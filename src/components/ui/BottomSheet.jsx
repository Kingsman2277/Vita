import { useEffect, useRef, useId } from 'react'
import { createPortal } from 'react-dom'
import IconButton from './IconButton'

// A zig-zag across the top: the sheet is a page torn out of the notebook.
const TORN = 'M0 12 L0 7 ' + Array.from({ length: 30 }, (_, i) => `L ${(i + 1) * 13} ${i % 2 ? 6 : 1}`).join(' ') + ' L390 12 Z'

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Mobile bottom sheet, centred dialog from 640px up. The focus trap, scroll
// lock and focus restore are carried over verbatim from ../Modal.jsx — that
// behaviour was already correct and shouldn't be re-derived.
// A receipt edge: a row of teeth along the top or bottom of the slip.
const TEETH = 'M0 0 ' + Array.from({ length: 36 }, (_, i) => `L ${i * 10 + 5} 8 L ${(i + 1) * 10} 0`).join(' ') + ' L360 0 Z'

export default function BottomSheet({ open, onClose, title, variant = 'page', receiptHead, children }) {
  const panelRef = useRef(null)
  const previouslyFocused = useRef(null)
  const onCloseRef = useRef(onClose)
  const titleId = useId()

  // Keep latest onClose in a ref so the effect below doesn't re-run
  // every time the parent re-renders (which would steal focus from inputs)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) {
      document.body.style.overflow = ''
      return
    }

    document.body.style.overflow = 'hidden'
    previouslyFocused.current = document.activeElement

    const focusFirst = () => {
      const panel = panelRef.current
      if (!panel) return
      const focusables = panel.querySelectorAll(FOCUSABLE)
      const target = focusables[0] || panel
      target.focus({ preventScroll: true })
    }
    const t = setTimeout(focusFirst, 0)

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusables = Array.from(panel.querySelectorAll(FOCUSABLE)).filter(
        el => !el.hasAttribute('disabled') && el.offsetParent !== null
      )
      if (focusables.length === 0) {
        e.preventDefault()
        return
      }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)

    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
      const prev = previouslyFocused.current
      if (prev && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true })
      }
    }
  }, [open])

  if (!open) return null

  const closeButton = (
    <IconButton
      size={40}
      label="Close"
      onClick={onClose}
      icon={
        <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      }
    />
  )

  // The + sheet is a till receipt (owner's idea): a narrow slip of thermal
  // paper with toothed edges that prints up from the bottom of the screen.
  if (variant === 'receipt') {
    return createPortal(
      <div
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] px-3 sm:px-0"
        onClick={onClose}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onClick={e => e.stopPropagation()}
          className="rc-slip relative w-full max-w-[380px] motion-safe:animate-[rc-print_520ms_cubic-bezier(0.2,0.8,0.2,1)]"
          style={{ marginBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          <svg aria-hidden="true" viewBox="0 0 360 8" preserveAspectRatio="none" className="absolute left-0 right-0 -top-[7px] w-full h-2 rotate-180">
            <path d={TEETH} fill="var(--rc-paper)" />
          </svg>
          <div className="rc-paper px-5 pt-4 pb-5 max-h-[84dvh] overflow-y-auto">
            <div className="flex justify-end -mb-6 relative z-[1]">
              <IconButton
                size={40}
                label="Close"
                onClick={onClose}
                className="!bg-transparent !text-[var(--rc-ink)] !border-[var(--rc-ink)]"
                icon={
                  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                }
              />
            </div>
            <div className="text-center">
              <p className="rc-shop">VITA</p>
              <h2 id={titleId} className="text-[13px] font-bold tracking-[0.14em] uppercase mt-1">{title}</h2>
              {receiptHead && <div className="text-[12px] opacity-70 mt-1">{receiptHead}</div>}
            </div>
            <div className="rc-rule my-4" aria-hidden="true" />
            {children}
          </div>
          <svg aria-hidden="true" viewBox="0 0 360 8" preserveAspectRatio="none" className="absolute left-0 right-0 -bottom-[7px] w-full h-2">
            <path d={TEETH} fill="var(--rc-paper)" />
          </svg>
        </div>
      </div>,
      document.body
    )
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center sm:justify-center bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
        className="relative w-full sm:max-w-[480px] motion-safe:animate-[ui-sheet-up_220ms_ease-out]"
      >
        {/* The torn top edge of a notebook page (phones only). */}
        <svg aria-hidden="true" viewBox="0 0 390 12" preserveAspectRatio="none" className="sm:hidden absolute left-0 right-0 -top-[11px] w-full h-3">
          <path d={TORN} fill="var(--wi-bg)" />
        </svg>
        <div
          className="nb-sheet bg-bg sm:rounded-sheet sm:border-2 sm:border-pen px-5 pt-4 max-h-[80dvh] overflow-y-auto"
          style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 id={titleId} className="nb-hand text-[32px]">{title}</h2>
            {closeButton}
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
