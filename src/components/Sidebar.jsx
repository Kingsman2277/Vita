import { NavLink } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useIsAdmin } from '../hooks/useAdmin'
import { useFeatures } from '../hooks/useFeatures'
import { AdminIcon, PlusIcon } from './NavIcons'
import { isTabVisible, TABS } from '../lib/nav'
import { Scribble } from './ui'
import { openProfile } from '../lib/profile'

/**
 * Desktop rail (>=768px). Same four destinations and the same "+" as the
 * mobile nav (docs/redesign §5) — labels stay here, where there is room
 * for them and no tab bar to crowd.
 *
 * Notebook look (redesign D × C): a handwritten "Vita" with the orange
 * scribble, the orange "Log something" with the pen outline, and the
 * current page as a pen-outlined paper tab with an orange scribble under
 * its label, so the state never rests on colour alone.
 */
function NavItem({ to, label, icon: Icon }) {
  return (
    <NavLink to={to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
      <Icon className="nav-item-icon" />
      <span className="nav-item-label">
        {label}
        <Scribble width="100%" className="nav-item-scribble" />
      </span>
    </NavLink>
  )
}

export default function Sidebar({ onQuickAdd }) {
  const { username } = useAuth()
  const { isAdmin } = useIsAdmin()
  const { hasFeature, loading: featuresLoading } = useFeatures()

  const visible = TABS.filter(t => isTabVisible(t, hasFeature))

  return (
    <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-64 bg-sidebar border-r-2 border-pen flex-col z-50">
      <div className="px-6 pt-7 pb-5">
        <p className="nb-hand text-[44px] leading-none">Vita</p>
        <Scribble width={92} className="mt-0.5" />
        <p className="nb-kicker text-muted mt-2">Life OS</p>
      </div>

      <div className="px-4 pb-4">
        <button
          type="button"
          onClick={onQuickAdd}
          className="nb-outline w-full h-12 rounded-[16px] bg-accent-fill text-white font-bold text-[15px] flex items-center justify-center gap-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <PlusIcon className="w-[18px] h-[18px]" />
          Log something
        </button>
      </div>

      <nav className="flex-1 px-4 space-y-1.5" aria-label="Main navigation">
        {/* Hold same-height placeholders while features resolve, so the
            rail doesn't visibly pop as rows arrive. */}
        {featuresLoading
          ? TABS.map(({ to }) => <div key={to} className="nav-item-skeleton" aria-hidden="true" />)
          : visible.map(tab => <NavItem key={tab.to} {...tab} />)}
      </nav>

      {username && isAdmin && (
        <div className="px-4 pt-3 pb-1 border-t border-divider mt-3">
          <NavItem to="/admin" label="Admin" icon={AdminIcon} />
        </div>
      )}

      {username && (
        <button
          type="button"
          onClick={openProfile}
          aria-label="Profile and settings"
          className="flex items-center gap-[10px] mx-3 mb-2 px-2 py-2 rounded-[14px] text-left hover:bg-[var(--nb-highlight)]/40"
        >
          <div
            className="w-9 h-9 shrink-0 rounded-full grid place-items-center bg-card border-2 border-pen nb-hand text-[19px] uppercase"
            aria-hidden="true"
          >
            {username.charAt(0)}
          </div>
          <div className="min-w-0">
            <p className="nb-hand text-[21px] truncate leading-tight capitalize pr-1.5">{username}</p>
            <p className="text-[11px] text-muted leading-tight mt-[1px]">Profile &amp; settings</p>
          </div>
        </button>
      )}
    </aside>
  )
}
