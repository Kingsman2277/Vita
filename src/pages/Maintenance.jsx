import { useState } from 'react'
import toast from 'react-hot-toast'
import { Button } from '../components/ui'
import { useAuth } from '../hooks/useAuth'

/**
 * Shown instead of the app to accounts the admin has paused while the app
 * is being reworked. "Check again" re-reads the pause flag; once it is
 * lifted the page reloads so the user lands on the newest build.
 */
export default function Maintenance({ onRecheck }) {
  const { signOut } = useAuth()
  const [checking, setChecking] = useState(false)

  const handleCheck = async () => {
    setChecking(true)
    const stillPaused = await onRecheck()
    setChecking(false)
    if (stillPaused) {
      toast('Still under maintenance — check back soon')
    } else {
      // Reload so the service worker serves the freshest version of the app.
      window.location.reload()
    }
  }

  return (
    <div className="min-h-dvh grid place-items-center bg-bg px-6 py-10">
      <div className="w-full max-w-[380px] bg-card rounded-card p-8 text-center">
        <span
          className="inline-grid place-items-center w-14 h-14 rounded-[18px] bg-accent text-white text-[26px]"
          aria-hidden="true"
        >
          🛠
        </span>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-fg mt-3.5">
          Maintenance in progress
        </h1>
        <p className="text-[14px] text-muted mt-3 leading-relaxed">
          Vita is getting a big update right now. Your data is safe — please
          check back soon to set up the new version.
        </p>

        <Button full onClick={handleCheck} disabled={checking} className="mt-7">
          {checking ? 'Checking…' : 'Check again'}
        </Button>
        <Button
          full
          variant="ghost"
          size="md"
          className="mt-2"
          onClick={() => signOut().catch(() => {})}
        >
          Sign out
        </Button>
      </div>
    </div>
  )
}
