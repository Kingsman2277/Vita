import { NavLink } from 'react-router-dom'
import { PlusIcon } from '../NavIcons'
import { useFeatures } from '../../hooks/useFeatures'
import { isTabVisible, TABS } from '../../lib/nav'

// Notebook tab bar (redesign D × C): a paper bar outlined in pen with a
// hard offset shadow, floating above the safe area. The current tab is in
// pen with an orange scribble under its label; the orange + sits in the
// middle. A fade behind it lets page content dissolve before the bar, and
// the page's bottom padding (.safe-bottom) lets the last row scroll clear.
function Tab({ to, label, icon: Icon }) {
  return (
    <NavLink
      to={to}
      className="flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-[2px] rounded-[18px] text-pen-2 [&.active]:text-pen"
    >
      {({ isActive }) => (
        <>
          <Icon className="w-[24px] h-[24px]" strokeWidth={isActive ? 2 : 1.6} />
          <span className={`text-[11px] leading-none truncate max-w-full ${isActive ? 'font-bold' : 'font-semibold'}`}>{label}</span>
          <svg aria-hidden="true" viewBox="0 0 40 6" className="w-[30px] h-[5px]" style={{ visibility: isActive ? 'visible' : 'hidden' }}>
            <path d="M2 4 C 12 1, 26 5, 38 2" fill="none" stroke="var(--wi-orange-fill)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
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
          className="nb-outline mx-auto max-w-[30rem] h-16 px-1.5 flex items-center rounded-[22px] bg-card"
        >
          {tabs.slice(0, half).map(tab => <Tab key={tab.to} {...tab} />)}

          <button
            type="button"
            onClick={onQuickAdd}
            aria-label="Log something: expense, food, weight or workout"
            title="Log something"
            className="nb-outline shrink-0 mx-1 w-[54px] h-[54px] rounded-full bg-accent-fill text-white grid place-items-center"
          >
            <PlusIcon className="w-[28px] h-[28px]" />
          </button>

          {tabs.slice(half).map(tab => <Tab key={tab.to} {...tab} />)}
        </div>
      </nav>
    </>
  )
}
