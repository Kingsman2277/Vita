import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { BottomSheet, Button } from './ui'
import { useAuth } from '../hooks/useAuth'
import { useIsAdmin } from '../hooks/useAdmin'

// Your profile (redesign step 5): what used to be the Me tab, now a sheet
// that opens from the avatar on Today and Vision, and from your name in
// the desktop sidebar. One sheet with three views, rather than sheets on
// top of sheets: the list, the username form and the password form.

const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[17px] text-fg focus:border-accent focus:shadow-none'

function Field({ label, children }) {
  return (
    <label className="block mb-4">
      <span className="wi-label block mb-1">{label}</span>
      {children}
    </label>
  )
}

function Row({ title, desc, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[56px] flex items-center gap-3 py-3 text-left border-b-2 border-dashed border-divider last:border-b-0"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold text-fg">{title}</span>
        {desc && <span className="block text-[13px] text-muted mt-0.5">{desc}</span>}
      </span>
      <svg className="w-4 h-4 shrink-0 text-pen" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
      </svg>
    </button>
  )
}

function BackLink({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="nb-hand text-[21px] min-h-11 -mt-2 mb-2 flex items-center gap-1">
      <span aria-hidden="true">←</span> back to profile
    </button>
  )
}

export default function ProfileSheet({ open, onClose }) {
  const navigate = useNavigate()
  const { username, user, signOut, updateUsername, updatePassword, verifyPassword } = useAuth()
  const { isAdmin } = useIsAdmin()
  const [view, setView] = useState('menu')
  const [nameForm, setNameForm] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' })
  const [savingPw, setSavingPw] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  // Always open on the list, with empty password fields.
  useEffect(() => {
    if (open) {
      setView('menu')
      setPwForm({ current: '', next: '', confirm: '' })
    }
  }, [open])

  const go = (path) => { onClose(); navigate(path) }

  const saveName = async (e) => {
    e.preventDefault()
    const clean = nameForm.trim().toLowerCase()
    if (!clean) return
    if (clean === username) { setView('menu'); return }
    setSavingName(true)
    try {
      await updateUsername(clean)
      toast.success(`Username changed to ${clean}`)
      setView('menu')
    } catch (err) {
      const msg = err?.message || 'Could not save username'
      toast.error(/already.*registered|exists|taken/i.test(msg) ? 'That username is already taken' : msg)
    }
    setSavingName(false)
  }

  const savePassword = async (e) => {
    e.preventDefault()
    if (pwForm.next !== pwForm.confirm) return toast.error("New passwords don't match")
    if (pwForm.next === pwForm.current) return toast.error('New password must be different from current')
    setSavingPw(true)
    try {
      // Re-auth first: a wrong current password fails before anything changes.
      await verifyPassword(pwForm.current)
      await updatePassword(pwForm.next)
      toast.success('Password updated')
      setPwForm({ current: '', next: '', confirm: '' })
      setView('menu')
    } catch (err) {
      toast.error(err?.message || 'Could not update password')
    }
    setSavingPw(false)
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    try { await signOut() }
    catch (err) {
      console.error('signOut error:', err)
      toast.error(err?.message || 'Sign out failed')
      setSigningOut(false)
    }
  }

  const since = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : null
  const name = username ? username.charAt(0).toUpperCase() + username.slice(1) : 'You'
  const pwInvalid = savingPw || !pwForm.current || pwForm.next.length < 8 || pwForm.next !== pwForm.confirm

  const title = view === 'username' ? 'Change username' : view === 'password' ? 'Change password' : 'Profile'

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      {view === 'menu' && (
        <>
          <div className="flex items-center gap-4 mb-4">
            <span
              className="w-[60px] h-[60px] shrink-0 rounded-full grid place-items-center bg-card border-2 border-pen nb-hand text-[32px]"
              style={{ boxShadow: '2px 2px 0 var(--nb-pen)' }}
              aria-hidden="true"
            >
              {name.charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="nb-hand text-[34px] leading-none truncate">{name}</p>
              <p className="text-[13px] text-muted mt-1.5 truncate">
                @{username || '—'}{since ? ` · on Vita since ${since}` : ''}
              </p>
            </div>
          </div>

          <div>
            <Row title="Change username" desc="2–32 characters · lowercase, digits, underscores" onClick={() => { setNameForm(username || ''); setView('username') }} />
            <Row title="Change password" desc="Checked against your current one first" onClick={() => setView('password')} />
            <Row title="Monthly summary & export" desc="Totals for the month, and a CSV" onClick={() => go('/money/insights')} />
            {isAdmin && <Row title="Admin" desc="Users, features and activity" onClick={() => go('/admin')} />}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="w-full min-h-[48px] mt-4 text-[16px] font-bold text-danger disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
          <p className="text-center text-[11px] text-muted mt-1">
            Signed in as <span className="font-mono">{user?.email || '—'}</span> · Vita v1.0
          </p>
        </>
      )}

      {view === 'username' && (
        <form onSubmit={saveName}>
          <BackLink onClick={() => setView('menu')} />
          <Field label="New username">
            <input
              value={nameForm}
              onChange={e => setNameForm(e.target.value)}
              className={LINE_INPUT}
              placeholder="e.g. matteo"
              autoComplete="username"
              minLength={2}
              maxLength={32}
              required
            />
          </Field>
          <Button full type="submit" disabled={savingName || !nameForm.trim()}>
            {savingName ? 'Saving…' : 'Save username'}
          </Button>
        </form>
      )}

      {view === 'password' && (
        <form onSubmit={savePassword}>
          <BackLink onClick={() => setView('menu')} />
          <Field label="Current password">
            <input type="password" autoComplete="current-password" value={pwForm.current}
              onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))}
              className={LINE_INPUT} placeholder="Verify it's you" required />
          </Field>
          <Field label="New password">
            <input type="password" autoComplete="new-password" value={pwForm.next}
              onChange={e => setPwForm(f => ({ ...f, next: e.target.value }))}
              className={LINE_INPUT} placeholder="At least 8 characters" minLength={8} required />
          </Field>
          <Field label="Confirm new password">
            <input type="password" autoComplete="new-password" value={pwForm.confirm}
              onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
              className={LINE_INPUT} placeholder="Type it again" minLength={8} required />
          </Field>
          <Button full type="submit" disabled={pwInvalid}>
            {savingPw ? 'Checking & saving…' : 'Save password'}
          </Button>
          <p className="text-[13px] text-muted mt-3">
            You stay signed in on this device; other devices will need the new password.
          </p>
        </form>
      )}
    </BottomSheet>
  )
}
