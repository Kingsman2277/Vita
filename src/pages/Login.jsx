import { useState } from 'react'
import { Button, Scribble, Tape } from '../components/ui'
import { useAuth } from '../hooks/useAuth'

// Sign in (redesign D × C), kept deliberately quiet: the graph paper, the
// handwritten wordmark, and one taped-in page with two ruled lines to
// write on. Mistakes are said in pen right under the form, not in a toast
// at the other end of the screen.

const LINE_INPUT = 'w-full bg-transparent border-0 border-b-2 border-pen rounded-none !px-0 py-2 text-[18px] text-fg placeholder:text-muted/70 focus:border-accent focus:shadow-none outline-none'

function EyeIcon({ open }) {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12s3.5-6.75 9.75-6.75S21.75 12 21.75 12s-3.5 6.75-9.75 6.75S2.25 12 2.25 12z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path strokeLinecap="round" d="M4 4l16 16" />}
    </svg>
  )
}

export default function Login() {
  const { signIn } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    // The button stays live; an empty field just gets the cursor.
    const form = e.currentTarget
    if (!username.trim()) return form.elements.username.focus()
    if (!password) return form.elements.password.focus()
    setSubmitting(true)
    setError('')
    try {
      await signIn({ username, password })
      // onAuthStateChange in useAuth swaps the router to the app shell.
    } catch (err) {
      const msg = err?.message || 'Sign in failed'
      setError(/invalid/i.test(msg) ? 'wrong username or password, try again' : msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main
      className="min-h-dvh flex flex-col items-center justify-center"
      style={{
        // Same gutters as every page: clear of the red margin line on phones.
        paddingTop: 'max(40px, env(safe-area-inset-top))',
        paddingBottom: 'max(32px, env(safe-area-inset-bottom))',
        paddingLeft: 'calc(env(safe-area-inset-left, 0px) + 30px)',
        paddingRight: 'calc(env(safe-area-inset-right, 0px) + 18px)',
      }}
    >
      <div className="w-full max-w-[360px]">
        <header className="mb-9">
          <h1 className="nb-hand text-[76px] leading-[0.9]">Vita</h1>
          <Scribble width={128} className="mt-1" />
          <p className="nb-hand text-[23px] text-pen-2 mt-3 leading-snug text-balance">money, body and goals, one page a day</p>
        </header>

        <form onSubmit={handleSubmit} noValidate className="nb-card nb-card-paper relative !px-6 !pt-7 !pb-6" style={{ '--tilt': '-0.6deg' }}>
          <Tape x="50%" tilt={-2} />

          <label className="block">
            <span className="wi-label block">Username</span>
            <input
              type="text"
              name="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
              value={username}
              onChange={e => { setUsername(e.target.value); setError('') }}
              className={LINE_INPUT}
              aria-invalid={!!error}
              required
              autoFocus
            />
          </label>

          <label className="block mt-6">
            <span className="wi-label block">Password</span>
            <span className="relative block">
              <input
                type={show ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError('') }}
                className={`${LINE_INPUT} pr-11`}
                aria-invalid={!!error}
                aria-describedby={error ? 'login-error' : undefined}
                required
              />
              <button
                type="button"
                onClick={() => setShow(s => !s)}
                className="absolute right-0 bottom-0 w-11 h-11 grid place-items-center text-pen-2"
                aria-label={show ? 'Hide password' : 'Show password'}
                aria-pressed={show}
              >
                <EyeIcon open={show} />
              </button>
            </span>
          </label>

          <p id="login-error" role="alert" className="nb-hand text-[21px] text-accent min-h-[30px] mt-2 leading-tight">
            {error}
          </p>

          <Button full type="submit" disabled={submitting} className="mt-1">
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="text-center text-[12px] text-muted mt-7">Private · accounts by invitation</p>
      </div>
    </main>
  )
}
