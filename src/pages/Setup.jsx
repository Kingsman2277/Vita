// Guided setup for someone new: bank, pay, then (optional) work money.
// Which steps are done comes from the person's data (src/lib/setup.js), so
// the flow can be left and picked up again at any point.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, Card } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import EmailAlertsSheet from '../components/connect/EmailAlertsSheet'
import BankCsvSheet from '../components/connect/BankCsvSheet'
import { useAuth } from '../hooks/useAuth'
import { useConnections } from '../hooks/useConnections'
import { useMoneyHub } from '../hooks/useMoneyHub'
import { emailSenders, providerById, providersIn } from '../lib/connectors'
import { readSetupFlags, setupProgress, setupSteps, suggestPayWords, writeSetupFlag } from '../lib/setup'

const inputClass = 'w-full bg-card-2 rounded-[12px] px-3.5 text-fg min-h-[44px]'
const ORDER = ['bank', 'pay', 'work']
const GENERIC_PAY_WORDS = ['payroll', 'direct deposit']

const Check = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
  </svg>
)

function StepDots({ index, steps }) {
  return (
    <div className="flex flex-col gap-2" aria-label={`Step ${index + 1} of ${steps.length}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Step {index + 1} of {steps.length}</p>
      <div className="flex gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <span
            key={s.id}
            className={`h-1.5 flex-1 rounded-full ${i === index ? 'bg-accent' : s.done ? 'bg-fg-2' : 'bg-card-2'}`}
          />
        ))}
      </div>
    </div>
  )
}

// A big, tappable option.
function Choice({ title, desc, onClick, disabled, selected }) {
  return (
    <Card onClick={disabled ? undefined : onClick} aria-disabled={disabled || undefined} className={selected ? 'ring-2 ring-accent' : ''}>
      <span className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold text-fg">{title}</span>
          {desc && <span className="block text-sm text-muted mt-0.5">{desc}</span>}
        </span>
        <span className="text-muted text-lg" aria-hidden="true">›</span>
      </span>
    </Card>
  )
}

function DoneLine({ children }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-[#34D399]">
      <span className="w-6 h-6 rounded-full grid place-items-center bg-[rgb(52_211_153/0.14)]"><Check /></span>
      {children}
    </p>
  )
}

// ---------------------------------------------------------------------------

export default function Setup() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const uid = user?.id || null
  const hub = useMoneyHub()
  const conn = useConnections()

  const [flags, setFlags] = useState(null)
  useEffect(() => { if (uid) setFlags(readSetupFlags(uid)) }, [uid])

  const steps = useMemo(
    () => setupSteps({ accounts: hub.accounts, transactions: hub.transactions, connections: conn.connections, skipped: { work: !!flags?.workSkipped } }),
    [hub.accounts, hub.transactions, conn.connections, flags],
  )
  const progress = setupProgress(steps)
  const loading = hub.loading || conn.loading || !flags

  // Where to start: the first step still to do. Chosen once, after loading.
  const [at, setAt] = useState(null) // 'bank' | 'pay' | 'work' | 'done'
  useEffect(() => {
    if (loading || at) return
    setAt(progress.next?.id || 'done')
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps

  // After a sheet closes we re-fetch; once the fresh data is in, move on if
  // that step is now done.
  const [checkStep, setCheckStep] = useState(null)
  useEffect(() => {
    if (!checkStep) return
    const s = steps.find(x => x.id === checkStep)
    if (s?.done && at === checkStep) goNext()
    setCheckStep(null)
  }, [checkStep, steps]) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = async () => { await Promise.all([hub.refetch(), conn.refetch()]) }
  const refreshThenCheck = async id => { await refresh(); setCheckStep(id) }

  const index = ORDER.indexOf(at)
  const goNext = () => setAt(index >= 0 && index < ORDER.length - 1 ? ORDER[index + 1] : 'done')
  const goBack = () => (index > 0 ? setAt(ORDER[index - 1]) : navigate('/home'))

  const setFlag = (flag, on) => {
    writeSetupFlag(uid, flag, on)
    setFlags(f => ({ ...(f || {}), [flag]: on }))
  }

  const stepOf = id => steps.find(s => s.id === id)

  return (
    <div
      className="mx-auto w-full max-w-[640px] px-4 pb-6 flex flex-col gap-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
    >
      <div className="flex items-center justify-between -my-2">
        {at === 'done' ? (
          <span />
        ) : (
          <button type="button" onClick={goBack} className="min-h-[44px] text-sm font-semibold text-accent">
            ‹ {index > 0 ? 'Back' : 'Home'}
          </button>
        )}
        {at && at !== 'done' && (
          <button type="button" onClick={goNext} className="min-h-[44px] text-sm font-semibold text-muted">
            Skip for now
          </button>
        )}
      </div>

      {loading || !at ? (
        <SkeletonLoader count={3} height="h-24" />
      ) : at === 'done' ? (
        <DoneScreen steps={steps} progress={progress} connections={conn.connections} onJump={setAt} onHome={() => navigate('/home')} onManage={() => navigate('/me/connections')} />
      ) : (
        <>
          <StepDots index={index} steps={steps} />
          {at === 'bank' && (
            <BankStep
              done={stepOf('bank').done}
              hub={hub}
              conn={conn}
              onRefreshThenCheck={() => refreshThenCheck('bank')}
              onNext={goNext}
            />
          )}
          {at === 'pay' && (
            <PayStep
              done={stepOf('pay').done}
              transactions={hub.transactions}
              connection={conn.byProvider('deposit_pay')}
              onSave={async keywords => {
                const row = conn.byProvider('deposit_pay')
                await conn.connect('deposit_pay', { ...(row?.settings || {}), keywords })
                toast.success('Pay words saved')
                goNext()
              }}
              onNext={goNext}
            />
          )}
          {at === 'work' && (
            <WorkStep
              connections={conn.connections}
              connect={async id => {
                await conn.connect(id)
                if (flags?.workSkipped) setFlag('workSkipped', false)
              }}
              onNo={() => { setFlag('workSkipped', true); setAt('done') }}
              onAddNotes={() => navigate('/money/sort?import=1')}
              onLater={() => setAt('done')}
            />
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Step 1: the bank

function BankStep({ done, hub, conn, onRefreshThenCheck, onNext }) {
  const [sheet, setSheet] = useState(null) // { type: 'account' | 'email' | 'csv', provider }
  const [busy, setBusy] = useState(false)
  const emailProviders = providersIn('bank').filter(p => p.method === 'email' && p.status === 'ready')
  const csv = providerById('bank_csv')

  const closeAndCheck = () => { setSheet(null); onRefreshThenCheck() }

  const pickLive = async provider => {
    if (!hub.accounts.length) return setSheet({ type: 'account', provider })
    await startLive(provider)
  }

  const startLive = async provider => {
    setBusy(true)
    try {
      await conn.connect(provider.id)
      setSheet({ type: 'email', provider })
    } catch (err) { toast.error(err?.message || 'Could not connect') }
    setBusy(false)
  }

  const pickFile = async () => {
    setBusy(true)
    try {
      if (!conn.byProvider(csv.id)) await conn.connect(csv.id)
      setSheet({ type: 'csv', provider: csv })
    } catch (err) { toast.error(err?.message || 'Could not connect') }
    setBusy(false)
  }

  const p = sheet?.provider
  return (
    <>
      <AppHeader title="Your bank" caption="Where your money comes from" />
      <p className="text-[15px] text-fg-2 -mt-2">How should Vita get your transactions?</p>

      {done && <DoneLine>Your bank is set up.</DoneLine>}

      <div className="flex flex-col gap-2.5">
        {emailProviders.map(x => (
          <Choice
            key={x.id}
            title={emailProviders.length > 1 ? `Live alerts from ${x.name}` : 'Live alerts'}
            desc={`For ${x.name}. Your bank's alert emails add each purchase within minutes.`}
            disabled={busy}
            onClick={() => pickLive(x)}
          />
        ))}
        <Choice
          title="Import a file from any bank"
          desc="Download your transactions from your bank's website and add the file."
          disabled={busy}
          onClick={pickFile}
        />
      </div>
      <p className="text-xs text-muted-2 px-1">
        Vita never asks for your bank login. You can change this later in Connections.
      </p>

      {done && <Button full onClick={onNext}>Next</Button>}

      <FirstAccountSheet
        open={sheet?.type === 'account'}
        provider={p}
        onClose={() => setSheet(null)}
        onSave={async account => {
          await hub.saveAccount(account)
          await startLive(p)
        }}
      />

      {sheet?.type === 'email' && (
        <EmailAlertsSheet
          open
          onClose={closeAndCheck}
          provider={p}
          senders={[...new Set([...emailSenders(conn.connections), ...(p?.senders || [])])]}
          createToken={hub.createToken}
        />
      )}

      <BankCsvSheet
        open={sheet?.type === 'csv'}
        onClose={closeAndCheck}
        accounts={hub.accounts}
        onImported={() => { hub.refetch(); conn.refetch() }}
      />
    </>
  )
}

// No account yet: ask for one before the alerts script, so the balance has
// somewhere to start from.
function FirstAccountSheet({ open, provider, onClose, onSave }) {
  const [kind, setKind] = useState('chequing')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const bank = provider?.name || ''

  useEffect(() => {
    if (!open) return
    setKind('chequing')
    setName(bank ? `${bank} Chequing` : 'Chequing')
    setAmount('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickKind = k => {
    setKind(k)
    const label = k === 'credit_card' ? 'Credit Card' : 'Chequing'
    setName(bank ? `${bank} ${label}` : label)
  }

  const isCard = kind === 'credit_card'
  const save = async e => {
    e.preventDefault()
    const n = Number(amount)
    if (amount === '' || !isFinite(n)) return toast.error('Type a number, like 1250.00')
    setBusy(true)
    try {
      await onSave({ kind, name: name.trim() || (isCard ? 'Credit Card' : 'Chequing'), starting_balance: n, institution: bank || null })
    } catch (err) { toast.error(err?.message || 'Could not save') }
    setBusy(false)
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Your account">
      <form onSubmit={save} className="flex flex-col gap-3">
        <p className="text-sm text-muted">Which account do the alerts come from?</p>
        <div className="flex gap-2">
          {[['chequing', 'Chequing'], ['credit_card', 'Credit card']].map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => pickKind(k)}
              className={`flex-1 h-11 rounded-[12px] text-[15px] font-semibold ${kind === k ? 'bg-accent-soft text-accent' : 'bg-card-2 text-fg-2'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="text-[13px] font-semibold text-fg-2" htmlFor="setup-account-name">Name</label>
        <input id="setup-account-name" className={`${inputClass} -mt-2`} value={name} onChange={e => setName(e.target.value)} placeholder="Name" />
        <label className="text-[13px] font-semibold text-fg-2" htmlFor="setup-account-balance">
          {isCard ? 'What your card owes today' : 'What your bank shows today'}
        </label>
        <input
          id="setup-account-balance"
          className={`${inputClass} -mt-2 text-2xl font-bold text-center`}
          type="number"
          inputMode="decimal"
          step="0.01"
          required
          value={amount}
          onChange={e => setAmount(e.target.value)}
          placeholder="0.00"
        />
        <p className="text-xs text-muted-2">Vita starts from this number and keeps it current as alerts come in.</p>
        <Button type="submit" full disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</Button>
      </form>
    </BottomSheet>
  )
}

// ---------------------------------------------------------------------------
// Step 2: pay

function PayStep({ done, transactions, connection, onSave, onNext }) {
  const [words, setWords] = useState(() => connection?.settings?.keywords || [])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const found = useMemo(() => suggestPayWords(transactions), [transactions])
  const has = w => words.some(x => x.toLowerCase() === w.toLowerCase())
  const suggestions = (found.length ? found : GENERIC_PAY_WORDS).filter(w => !has(w))

  const addWord = w => {
    const t = String(w || '').trim()
    if (t && !has(t)) setWords(ws => [...ws, t])
  }
  const submitDraft = e => {
    e.preventDefault()
    addWord(draft)
    setDraft('')
  }
  const save = async () => {
    setBusy(true)
    try { await onSave(words) } catch (err) { toast.error(err?.message || 'Could not save') }
    setBusy(false)
  }

  const saved = connection?.settings?.keywords || []
  const unchanged = done && saved.length === words.length && saved.every(w => has(w))

  return (
    <>
      <AppHeader title="Your pay" caption="So Vita knows when money lands" />
      <p className="text-[15px] text-fg-2 -mt-2">
        Pick a word that's on your pay deposits, like "Payroll" or your employer's name.
      </p>

      {suggestions.length > 0 && (
        <div>
          <p className="text-[13px] font-semibold text-fg-2">{found.length ? 'Seen more than once in your deposits' : 'Common ones'}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            {suggestions.map(w => (
              <button
                key={w}
                type="button"
                onClick={() => addWord(w)}
                className="h-9 px-3 rounded-full bg-card-2 text-[13px] font-semibold text-fg-2"
              >
                + {w}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={submitDraft} className="flex gap-2">
        <input
          className={inputClass}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Type a word"
          aria-label="A word on your pay deposits"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="shrink-0 h-[44px] px-4 rounded-[12px] bg-card-2 text-[15px] font-semibold text-fg disabled:opacity-40"
        >
          Add
        </button>
      </form>

      <div>
        <p className="text-[13px] font-semibold text-fg-2">Your pay words</p>
        <div className="flex flex-wrap gap-1.5 mt-2 min-h-[32px]">
          {words.length === 0 && <span className="text-sm text-muted-2">None yet. Tap one above or type your own.</span>}
          {words.map(w => (
            <span key={w} className="inline-flex items-center gap-0.5 pl-2.5 pr-0.5 rounded-md bg-accent-soft text-sm font-semibold text-accent">
              {w}
              <button
                type="button"
                aria-label={`Remove ${w}`}
                onClick={() => setWords(ws => ws.filter(x => x !== w))}
                className="w-8 h-8 grid place-items-center rounded text-base"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      {unchanged ? (
        <Button full onClick={onNext}>Next</Button>
      ) : (
        <Button full disabled={busy || words.length === 0} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Step 3: work money (optional)

function WorkStep({ connections, connect, onNo, onAddNotes, onLater }) {
  const ready = providersIn('work').filter(p => p.status === 'ready')
  const current = (connections || []).find(c => c.category === 'work' && providerById(c.provider))
  const [mode, setMode] = useState(current ? 'connected' : 'ask') // ask | pick | connected
  const [busy, setBusy] = useState(false)
  const app = current ? providerById(current.provider) : null

  const pick = async provider => {
    setBusy(true)
    try {
      await connect(provider.id)
      setMode('connected')
    } catch (err) { toast.error(err?.message || 'Could not connect') }
    setBusy(false)
  }

  return (
    <>
      <AppHeader title="Work money" caption="Optional" />

      {mode === 'ask' && (
        <>
          <p className="text-[15px] text-fg-2 -mt-2">Does your work pay you back for things you buy?</p>
          <div className="flex flex-col gap-2.5">
            <Choice title="Yes" desc="Vita matches what you paid to what work pays back." onClick={() => setMode('pick')} />
            <Choice title="No" desc="You can turn this on later in Connections." onClick={onNo} />
          </div>
        </>
      )}

      {mode === 'pick' && (
        <>
          <p className="text-[15px] text-fg-2 -mt-2">Where do you keep notes of what you spent for work?</p>
          <div className="flex flex-col gap-2.5">
            {ready.map(p => (
              <Choice key={p.id} title={p.name} desc={p.blurb} disabled={busy} onClick={() => pick(p)} />
            ))}
          </div>
        </>
      )}

      {mode === 'connected' && (
        <>
          <DoneLine>{app ? `${app.name} is connected.` : 'Connected.'}</DoneLine>
          <p className="text-[15px] text-fg-2">
            Add your notes now and Vita will show what work still owes you. You can also do it later from Sort.
          </p>
          <Button full onClick={onAddNotes}>Add notes now</Button>
          <Button full variant="secondary" onClick={onLater}>Later</Button>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------

function DoneScreen({ steps, progress, connections, onJump, onHome, onManage }) {
  const hasWork = (connections || []).some(c => c.category === 'work')
  if (!progress.complete) {
    const left = steps.filter(s => !s.done && !(s.optional && s.skipped))
    return (
      <>
        <AppHeader title="Nearly there" caption={`${progress.done} of ${progress.total} done`} />
        <p className="text-[15px] text-fg-2 -mt-2">Finish these when you're ready. Vita works better with them.</p>
        <div className="flex flex-col gap-2.5">
          {left.map(s => <Choice key={s.id} title={s.title} desc={s.optional ? 'Optional' : null} onClick={() => onJump(s.id)} />)}
        </div>
        <Button full variant="secondary" onClick={onHome}>Go to Home</Button>
      </>
    )
  }
  return (
    <>
      <div className="flex flex-col items-center text-center gap-3 pt-6">
        <span className="w-16 h-16 rounded-full grid place-items-center bg-[rgb(52_211_153/0.14)] text-[#34D399]">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </span>
        <h1 className="text-[26px] font-bold tracking-[-0.02em] text-fg">You're set up</h1>
        <p className="text-[15px] text-fg-2">Here's what you'll see now.</p>
      </div>
      <Card>
        <ul className="flex flex-col gap-3 text-[15px] text-fg-2">
          <li><b className="text-fg">Your spending and balance</b> in Money, kept up to date.</li>
          <li><b className="text-fg">Paydays</b> marked as they land.</li>
          {hasWork && <li><b className="text-fg">Work purchases</b> to sort, and what work still owes you.</li>}
        </ul>
      </Card>
      <Button full onClick={onHome}>Go to Home</Button>
      <button type="button" onClick={onManage} className="min-h-[44px] text-sm font-semibold text-muted">
        Change connections
      </button>
    </>
  )
}
