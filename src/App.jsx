import { lazy, Suspense, useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import BottomNav from './components/ui/BottomNav'
import QuickAddSheet from './components/QuickAddSheet'
import ProfileSheet from './components/ProfileSheet'
import Sidebar from './components/Sidebar'
import SkeletonLoader from './components/SkeletonLoader'
import Login from './pages/Login'
import Maintenance from './pages/Maintenance'

// Routes are split so the first load does not carry every screen, its
// charts and the camera. Login stays eager: it is the first paint for a
// signed-out visitor, and a spinner in front of it would be worse.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Money = lazy(() => import('./pages/Money'))
const Body = lazy(() => import('./pages/Body'))
const Vision = lazy(() => import('./pages/Vision'))
const Admin = lazy(() => import('./pages/Admin'))
const DevUI = lazy(() => import('./pages/DevUI'))
import { LEGACY_REDIRECTS } from './lib/nav'
import { useAuth } from './hooks/useAuth'
import { usePauseStatus } from './hooks/usePauseStatus'

function RouteFallback() {
  return (
    <div className="page-container">
      <SkeletonLoader count={4} height="h-28" />
    </div>
  )
}

export default function App() {
  const { isAuthenticated, user, loading } = useAuth()
  const { paused, loading: pauseLoading, recheck } = usePauseStatus(user?.id)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [quickAddType, setQuickAddType] = useState(null)
  const [profileOpen, setProfileOpen] = useState(false)

  // Any screen can open the + sheet on a given type (Today's "Log your
  // weight" row, for one) with openQuickAdd() from lib/quickAdd.js.
  useEffect(() => {
    const onOpen = (e) => { setQuickAddType(e.detail?.type || null); setQuickAddOpen(true) }
    window.addEventListener('vita:quick-add', onOpen)
    return () => window.removeEventListener('vita:quick-add', onOpen)
  }, [])

  // The avatar on Today and Vision opens your profile (lib/profile.js).
  useEffect(() => {
    const onOpen = () => setProfileOpen(true)
    window.addEventListener('vita:profile', onOpen)
    return () => window.removeEventListener('vita:profile', onOpen)
  }, [])

  // While we resolve the persisted session, show a neutral shell instead
  // of flashing the login screen to already-signed-in users.
  if (loading || (isAuthenticated && pauseLoading)) {
    return (
      <div className="min-h-dvh bg-background text-foreground">
        <div className="page-container"><SkeletonLoader count={4} height="h-28" /></div>
      </div>
    )
  }

  if (!isAuthenticated) return <Login />

  // The admin can pause other accounts while the app is being reworked.
  if (paused) return <Maintenance onRecheck={recheck} />

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <Sidebar onQuickAdd={() => { setQuickAddType(null); setQuickAddOpen(true) }} />
      <div className="safe-bottom">
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />

          {/* Always available */}
          <Route path="/home" element={<Dashboard />} />
          <Route path="/vision" element={<Vision />} />
          <Route path="/admin" element={<Admin />} />

          {/* Tab containers — each filters its own segments by feature */}
          <Route path="/money" element={<Money />} />
          <Route path="/money/:segment" element={<Money />} />
          <Route path="/body" element={<Body />} />
          <Route path="/body/:segment" element={<Body />} />

          {/* The app is an installed PWA, so old bookmarks and the
              home-screen shortcut can still point at any previous path. */}
          {Object.entries(LEGACY_REDIRECTS).map(([from, to]) => (
            <Route key={from} path={from} element={<Navigate to={to} replace />} />
          ))}

          {/* Component gallery for the redesign — dev builds only, never shipped. */}
          {import.meta.env.DEV && <Route path="/dev/ui" element={<DevUI />} />}

          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
        </Suspense>
      </div>
      <BottomNav onQuickAdd={() => { setQuickAddType(null); setQuickAddOpen(true) }} />
      <QuickAddSheet open={quickAddOpen} preferredType={quickAddType} onClose={() => setQuickAddOpen(false)} />
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  )
}
