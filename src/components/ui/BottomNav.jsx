import { NavLink } from 'react-router-dom'
import { PlusIcon } from '../NavIcons'
import { useFeatures } from '../../hooks/useFeatures'
import { isTabVisible, TABS } from '../../lib/nav'

// Warm Instrument tab bar (redesign B + C, spec page 5): a frosted pill
// that floats above the safe area, icons with labels, and the orange +
// raised in the middle. A fade sits behind it so page content dissolves
// before it reaches the bar instead of showing through the labels; the
// page's own bottom padding (.safe-bottom) lets the last row scroll clear.
function Tab({ to, label, icon: Icon }) {
  return (
    <NavLink
      to={to}
      className="flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-[3px] rounded-[22px] text-muted [&.active]:text-fg"
    >
      {({ isActive }) => (
        <>
          <Icon className="w-[24px] h-[24px]" strokeWidth={isActive ? 1.9 : 1.5} />
          <span className={`text-[13px] leading-none truncate max-w-full ${isActive ? 'font-semibold' : ''}`}>{label}</span>
        </>
      )}
    </NavLink>
  )
}

export default function BottomNav({ onQuickAdd }) {
  const { hasFeature, loading } = useFeatures()

  // Until features resolve, show only the always-on tabs. A gated tab that
  // appears and then vanishes is worse than one that arrives a beat late.
  const tabs = TABS.filter(t => (loading ? !t.features : isTabVisible(t, hasFeature)))
  const half = Math.ceil(tabs.length / 2)

  return (
    <>
      {/* The fade: content dissolves into the page colour before the bar. */}
      <div
        aria-hidden="true"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 pointer-events-none bg-gradient-to-b from-transparent to-bg to-55%"
        style={{ height: 'calc(max(10px, env(safe-area-inset-bottom)) + 64px + 36px)' }}
      />
      <nav
        className="md:hidden fixed inset-x-3 z-40"
        style={{ bottom: 'max(10px, env(safe-area-inset-bottom))' }}
        aria-label="Main navigation"
      >
        <div
          className="mx-auto max-w-[30rem] h-16 px-1.5 flex items-center rounded-[32px] bg-frost border border-line/60 shadow-panel"
          style={{ WebkitBackdropFilter: 'blur(14px) saturate(140%)', backdropFilter: 'blur(14px) saturate(140%)' }}
        >
          {tabs.slice(0, half).map(tab => <Tab key={tab.to} {...tab} />)}

          <button
            type="button"
            onClick={onQuickAdd}
            aria-label="Log something: expense, food, weight or workout"
            title="Log something"
            className="shrink-0 mx-1 -mt-5 w-[60px] h-[60px] rounded-full bg-accent-fill text-[#24211d] grid place-items-center"
            style={{ boxShadow: '0 10px 24px -8px rgb(196 84 31 / 0.55)' }}
          >
            <PlusIcon className="w-[28px] h-[28px]" />
          </button>

          {tabs.slice(half).map(tab => <Tab key={tab.to} {...tab} />)}
        </div>
      </nav>
    </>
  )
}
