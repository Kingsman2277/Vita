import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, Card, ListRow, SectionHeader, SegmentedControl, TagPill } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import { useMoneyHub } from '../hooks/useMoneyHub'
import { formatCurrency } from '../lib/helpers'
import {
  accountOf, billsLeft, buildFlags, cardOwing, gmailScript, monthFlows, nextBill,
  owedTotals, runningBalance, safeToSpend,
} from '../lib/moneyHub'

const inputClass = 'w-full bg-card-2 rounded-[12px] px-3.5 text-fg min-h-[44px]'
const PERSONAL = 'Personal'

function timeAgo(ts) {
  if (!ts) return null
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

function shortDate(ts) {
  return new Date(ts).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
}

function Chip({ label, value, tone = 'neutral', onClick }) {
  const tones = { neutral: 'text-fg', good: 'text-[#34D399]', warn: 'text-accent', bad: 'text-danger' }
  return (
    <button type="button" onClick={onClick} className="shrink-0 bg-card rounded-tile px-3.5 py-2.5 text-left min-w-[118px]">
      <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{label}</span>
      <span className={`block text-[17px] font-bold tabular-nums ${tones[tone]}`}>{value}</span>
    </button>
  )
}

export default function MoneyHub() {
  const hub = useMoneyHub()
  const { accounts, transactions, owed, recurring, connected, loading, lastEvent } = hub
  const [, tick] = useState(0)
  const [sheet, setSheet] = useState(null) // {type, item}
  const [pulse, setPulse] = useState(false)

  // Re-render every 30 s so "updated x min ago" stays honest.
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!lastEvent) return
    setPulse(true)
    const t = setTimeout(() => setPulse(false), 1600)
    return () => clearTimeout(t)
  }, [lastEvent])

  const chequing = accountOf(accounts, 'chequing')
  const card = accountOf(accounts, 'credit_card')
  const balance = runningBalance(chequing, transactions)
  const owing = cardOwing(card, transactions)
  const flows = monthFlows(transactions)
  const bills = billsLeft(recurring)
  const safe = safeToSpend(balance, bills.total, owing)
  const upcoming = nextBill(recurring, new Date(), 7)
  const owedInfo = owedTotals(owed)
  const flags = useMemo(() => buildFlags({ transactions, owed, recurring }), [transactions, owed, recurring])
  const lastAlert = transactions.find(t => t.source === 'cibc_email')
  const updated = timeAgo(lastAlert?.created_at || connected?.last_used_at)
  const feed = transactions.slice(0, 20)

  if (loading) {
    return <div className="page-container"><SkeletonLoader count={4} height="h-28" /></div>
  }

  const close = () => setSheet(null)

  return (
    <div
      className="mx-auto w-full max-w-[640px] px-4 pb-6 flex flex-col gap-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
    >
      <AppHeader title="Money hub" caption={connected ? 'CIBC alerts connected' : 'Connect your CIBC alerts to go live'} />

      {/* Balance hero */}
      {chequing ? (
        <Card onClick={() => setSheet({ type: 'account', item: chequing })}>
          <div className="flex items-center justify-between">
            <p className="text-[13px] text-muted">{chequing.name}</p>
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-[#34D399]' : 'bg-muted-2'} ${pulse ? 'animate-ping' : ''}`} />
              {connected ? `Live · updated ${updated || 'when the next alert lands'}` : 'Manual'}
            </span>
          </div>
          <p className={`text-[38px] font-bold tracking-[-0.02em] tabular-nums leading-tight mt-1 ${balance < 0 ? 'text-danger' : 'text-fg'} ${pulse ? 'transition-colors' : ''}`}>
            {formatCurrency(balance)}
          </p>
          <div className="flex gap-5 mt-3 text-sm">
            <span className="text-muted">In this month <span className="font-bold text-[#34D399] tabular-nums">+{formatCurrency(flows.in)}</span></span>
            <span className="text-muted">Out <span className="font-bold text-fg tabular-nums">−{formatCurrency(flows.out)}</span></span>
          </div>
          <p className="text-[11px] text-muted-2 mt-2">Started at {formatCurrency(chequing.starting_balance)} on {shortDate(chequing.starting_at)}. Tap to reset.</p>
        </Card>
      ) : (
        <Card>
          <p className="text-[17px] font-semibold text-fg">Start your live balance</p>
          <p className="text-sm text-muted mt-1">Type what your CIBC chequing shows right now. Every alert after that moves it up or down.</p>
          <Button className="mt-4" full onClick={() => setSheet({ type: 'account', item: { kind: 'chequing', name: 'CIBC Chequing' } })}>
            Set starting balance
          </Button>
        </Card>
      )}

      {/* Chips */}
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1">
        <Chip label="Safe to spend" value={safe == null ? '—' : formatCurrency(safe)} tone={safe == null ? 'neutral' : safe < 0 ? 'bad' : 'good'} onClick={() => setSheet({ type: 'safe' })} />
        <Chip
          label="Card owing"
          value={owing == null ? 'Add card' : formatCurrency(owing)}
          tone={owing ? 'warn' : 'neutral'}
          onClick={() => setSheet({ type: 'account', item: card || { kind: 'credit_card', name: 'CIBC Credit Card' } })}
        />
        <Chip label="Owed to you" value={formatCurrency(owedInfo.total)} onClick={() => document.getElementById('owed')?.scrollIntoView({ behavior: 'smooth' })} />
        {upcoming && <Chip label={`${upcoming.name} · ${upcoming.day_of_month}th`} value={formatCurrency(upcoming.amount)} />}
      </div>

      {/* Flags */}
      {flags.length > 0 && (
        <div className="flex flex-col gap-2">
          {flags.map(f => (
            <button
              key={f.key}
              type="button"
              onClick={() => f.key === 'review' && document.getElementById('feed')?.scrollIntoView({ behavior: 'smooth' })}
              className={`text-left rounded-tile px-3.5 py-3 text-sm ${f.tone === 'attention' ? 'bg-accent-soft text-fg' : 'bg-card text-fg-2'}`}
            >
              {f.tone === 'attention' ? '⚑ ' : '◷ '}{f.text}
            </button>
          ))}
        </div>
      )}

      {/* Still owed */}
      <Card>
        <div id="owed" />
        <SectionHeader title="Still owed to you" action={{ label: 'Add', onClick: () => setSheet({ type: 'owed', item: null }) }} />
        <p className="text-[28px] font-bold text-fg tabular-nums mt-1">
          {formatCurrency(owedInfo.total)}
          {owedInfo.otherCurrency > 0 && <span className="text-sm font-semibold text-muted"> + {owedInfo.otherCurrency} in another currency</span>}
        </p>
        {Object.keys(owedInfo.byBusiness).length > 1 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {Object.entries(owedInfo.byBusiness).map(([b, v]) => (
              <TagPill key={b} tone="neutral">{b} {formatCurrency(v)}</TagPill>
            ))}
          </div>
        )}
        <div className="mt-2">
          {owedInfo.open.length === 0 && <p className="text-sm text-muted py-3">Nothing outstanding. Nice.</p>}
          {owedInfo.open.map(o => (
            <ListRow
              key={o.id}
              icon="⏳"
              title={o.who}
              meta={<><TagPill>{o.business || 'Other'}</TagPill><span className="truncate">{o.what || ''}{o.due_on ? ` · due ${shortDate(o.due_on)}` : ''}</span></>}
              amount={!o.currency || o.currency === 'CAD' ? formatCurrency(o.amount) : `${o.currency} ${Number(o.amount).toFixed(2)}`}
              onClick={() => setSheet({ type: 'owed', item: o })}
            />
          ))}
        </div>
      </Card>

      {/* Live feed */}
      <Card>
        <div id="feed" />
        <SectionHeader title="Money in and out" action={{ label: 'Add', onClick: () => setSheet({ type: 'tx', item: null }) }} />
        <div className="mt-1">
          {feed.length === 0 && (
            <p className="text-sm text-muted py-3">
              {connected ? 'Waiting for your first CIBC alert.' : 'Connect your CIBC alerts below and each purchase or deposit shows up here within minutes.'}
            </p>
          )}
          {feed.map(t => (
            <ListRow
              key={t.id}
              icon={t.needs_review ? '❓' : t.direction === 'in' ? '↓' : '↑'}
              title={t.needs_review ? 'Alert to sort' : t.merchant || (t.direction === 'in' ? 'Money in' : 'Spending')}
              meta={<>
                {t.business && <TagPill>{t.business}</TagPill>}
                <span className="truncate">{shortDate(t.occurred_at)} · {t.source === 'cibc_email' ? 'CIBC alert' : t.source}{t.needs_review && t.subject ? ` · ${t.subject}` : ''}</span>
              </>}
              amount={t.needs_review ? 'Sort' : `${t.direction === 'in' ? '+' : '−'}${formatCurrency(t.amount)}`}
              onClick={() => setSheet({ type: 'tx', item: t })}
            />
          ))}
        </div>
      </Card>

      {/* Connect */}
      <Card>
        <p className="text-[15px] font-semibold text-fg">{connected ? 'CIBC alerts are connected' : 'Connect CIBC alerts'}</p>
        <p className="text-sm text-muted mt-1">
          {connected
            ? `Last sync ${timeAgo(connected.last_used_at) || 'not yet'}. Make a new key if you ever need to reconnect.`
            : 'Zapier or a small Google script sends each CIBC alert email here. It takes a few minutes, and Vita never sees your bank login.'}
        </p>
        <Button className="mt-3" variant={connected ? 'secondary' : 'primary'} size="md" full onClick={() => setSheet({ type: 'connect' })}>
          {connected ? 'Make a new key' : 'Connect alerts'}
        </Button>
      </Card>

      <AccountSheet open={sheet?.type === 'account'} item={sheet?.item} onClose={close} hub={hub} />
      <OwedSheet open={sheet?.type === 'owed'} item={sheet?.item} onClose={close} hub={hub} />
      <TxSheet open={sheet?.type === 'tx'} item={sheet?.item} onClose={close} hub={hub} accounts={accounts} />
      <ConnectSheet open={sheet?.type === 'connect'} onClose={close} hub={hub} />
      <BottomSheet open={sheet?.type === 'safe'} onClose={close} title="Safe to spend">
        <div className="flex flex-col gap-2 text-sm">
          <Row label="Chequing balance" value={balance == null ? '—' : formatCurrency(balance)} />
          <Row label={`Bills still to come this month (${bills.items.length})`} value={`−${formatCurrency(bills.total)}`} />
          <Row label="Credit card owing" value={`−${formatCurrency(owing || 0)}`} />
          <div className="border-t border-divider pt-2"><Row label="Safe to spend" value={safe == null ? '—' : formatCurrency(safe)} bold /></div>
          <p className="text-xs text-muted mt-2">Bills come from your recurring list on the Budget tab.</p>
        </div>
      </BottomSheet>
    </div>
  )
}

function Row({ label, value, bold }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={bold ? 'font-semibold text-fg' : 'text-muted'}>{label}</span>
      <span className={`tabular-nums ${bold ? 'font-bold text-fg' : 'text-fg'}`}>{value}</span>
    </div>
  )
}

function AccountSheet({ open, item, onClose, hub }) {
  const [amount, setAmount] = useState('')
  const [name, setName] = useState('')
  useEffect(() => {
    if (open) { setAmount(item?.id ? String(item.starting_balance) : ''); setName(item?.name || '') }
  }, [open, item])
  const isCard = item?.kind === 'credit_card'
  const save = async e => {
    e.preventDefault()
    try {
      await hub.saveAccount({ id: item?.id, kind: item?.kind, name: name || item?.name, starting_balance: amount })
      toast.success('Saved')
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={isCard ? 'Credit card owing' : 'Starting balance'}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          {isCard
            ? 'Type what your CIBC card owes right now. Purchases add to it and payments take it down.'
            : 'Type what CIBC shows for this account right now. Alerts from this moment on keep it current.'}
        </p>
        <input className={inputClass} value={name} onChange={e => setName(e.target.value)} placeholder="Name" />
        <input className={`${inputClass} text-2xl font-bold text-center`} type="number" inputMode="decimal" step="0.01" required autoFocus value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" />
        <Button type="submit" full>Save</Button>
      </form>
    </BottomSheet>
  )
}

function OwedSheet({ open, item, onClose, hub }) {
  const blank = { who: '', what: '', amount: '', business: '', due_on: '' }
  const [f, setF] = useState(blank)
  useEffect(() => {
    if (open) setF(item ? { who: item.who, what: item.what || '', amount: String(item.amount), business: item.business || '', due_on: item.due_on || '' } : blank)
  }, [open, item]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }))
  const save = async e => {
    e.preventDefault()
    const row = { who: f.who, what: f.what || null, amount: Number(f.amount), business: f.business || null, due_on: f.due_on || null }
    try {
      if (item) await hub.updateOwed(item.id, row)
      else await hub.addOwed(row)
      toast.success('Saved')
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }
  const paid = async () => {
    try { await hub.markPaid(item.id); toast.success('Marked paid'); onClose() } catch (err) { toast.error(err?.message || 'Could not update') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={item ? item.who : 'Money owed to you'}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <input className={inputClass} required value={f.who} onChange={set('who')} placeholder="Who owes it" />
        <input className={inputClass} value={f.what} onChange={set('what')} placeholder="What for" />
        <input className={`${inputClass} text-xl font-bold`} required type="number" inputMode="decimal" step="0.01" value={f.amount} onChange={set('amount')} placeholder="Amount" />
        <input className={inputClass} value={f.business} onChange={set('business')} placeholder="Business (keeps it apart from personal money)" />
        <label className="text-xs text-muted">Due date (optional)</label>
        <input className={inputClass} type="date" value={f.due_on} onChange={set('due_on')} />
        <Button type="submit" full>Save</Button>
        {item && <Button variant="secondary" full onClick={paid}>Mark as paid</Button>}
      </form>
    </BottomSheet>
  )
}

function TxSheet({ open, item, onClose, hub, accounts }) {
  const blank = { amount: '', direction: 'out', merchant: '', business: '', account_id: accounts.find(a => a.kind === 'chequing')?.id || '' }
  const [f, setF] = useState(blank)
  useEffect(() => {
    if (!open) return
    setF(item
      ? { amount: item.amount ? String(item.amount) : '', direction: item.direction, merchant: item.merchant || '', business: item.business || '', account_id: item.account_id || '' }
      : blank)
  }, [open, item]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }))
  const save = async e => {
    e.preventDefault()
    const row = {
      amount: Number(f.amount),
      direction: f.direction,
      merchant: f.merchant || null,
      business: f.business && f.business !== PERSONAL ? f.business : null,
      account_id: f.account_id || null,
    }
    try {
      if (item) await hub.updateTransaction(item.id, { ...row, needs_review: false })
      else await hub.addTransaction({ ...row, occurred_at: new Date().toISOString() })
      toast.success('Saved')
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }
  const remove = async () => {
    try { await hub.deleteTransaction(item.id); onClose() } catch (err) { toast.error(err?.message || 'Could not delete') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={item?.needs_review ? 'Sort this alert' : item ? 'Edit' : 'Add money in or out'}>
      <form onSubmit={save} className="flex flex-col gap-3">
        {item?.subject && <p className="text-sm text-muted">Alert: {item.subject}</p>}
        <div className="flex bg-seg-track rounded-[12px] p-1">
          {['out', 'in'].map(d => (
            <button key={d} type="button" onClick={() => setF(s => ({ ...s, direction: d }))}
              className={`flex-1 h-10 rounded-[9px] text-sm font-semibold ${f.direction === d ? 'bg-white-btn text-bg' : 'text-fg-2'}`}>
              {d === 'out' ? 'Money out' : 'Money in'}
            </button>
          ))}
        </div>
        <input className={`${inputClass} text-2xl font-bold text-center`} required type="number" inputMode="decimal" step="0.01" value={f.amount} onChange={set('amount')} placeholder="0.00" />
        <input className={inputClass} value={f.merchant} onChange={set('merchant')} placeholder="Where / who" />
        <select className={inputClass} value={f.account_id} onChange={set('account_id')}>
          <option value="">No account</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <input className={inputClass} value={f.business} onChange={set('business')} placeholder="Business (leave blank if personal)" />
        <Button type="submit" full>Save</Button>
        {item && <Button variant="ghost" full onClick={remove}>Delete</Button>}
      </form>
    </BottomSheet>
  )
}

function ConnectSheet({ open, onClose, hub }) {
  const [mode, setMode] = useState('zapier')
  const [script, setScript] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!open) { setScript(''); setKey('') } }, [open])
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ingest-bank-alert`
  const host = (() => { try { return new URL(url).host } catch { return '' } })()
  const make = async () => {
    setBusy(true)
    try {
      const token = await hub.createToken()
      if (mode === 'zapier') setKey(token)
      else setScript(gmailScript({ url, token }))
    } catch (err) { toast.error(err?.message || 'Could not make your key') }
    setBusy(false)
  }
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied') } catch { toast.error('Select the text and copy it') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Connect CIBC alerts">
      <SegmentedControl
        value={mode}
        onChange={(v) => { setMode(v); setScript(''); setKey('') }}
        options={[{ value: 'zapier', label: 'Zapier' }, { value: 'script', label: 'Google script' }]}
      />
      {mode === 'zapier' ? (
        <>
          <ol className="mt-4 text-sm text-fg-2 flex flex-col gap-2 list-decimal pl-5">
            <li>Tap the button below to make your Vita key. A new key replaces the old one.</li>
            <li>In Zapier, open Apps, choose Add connection, then API by Zapier.</li>
            <li>Pick <b>Static Headers</b>. Paste the header line into Headers and the address into Domain filter. Name it Vita.</li>
            <li>Tell Claude it's connected, and it will switch the workflow on.</li>
          </ol>
          {!key ? (
            <Button className="mt-4" full disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make my Zapier key'}</Button>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              <p className="text-xs text-muted">Header line</p>
              <input readOnly value={`X-Vita-Key: ${key}`} className={`${inputClass} font-mono text-[11px]`} onFocus={e => e.target.select()} />
              <Button full onClick={() => copy(`X-Vita-Key: ${key}`)}>Copy header line</Button>
              <p className="text-xs text-muted mt-2">Domain filter</p>
              <input readOnly value={host} className={`${inputClass} font-mono text-[11px]`} onFocus={e => e.target.select()} />
              <Button full variant="secondary" onClick={() => copy(host)}>Copy address</Button>
              <p className="text-xs text-muted">Keep this key private: anything holding it can add alerts to your hub. You'll only see it once.</p>
            </div>
          )}
        </>
      ) : (
        <>
          <ol className="mt-4 text-sm text-fg-2 flex flex-col gap-2 list-decimal pl-5">
            <li>Make sure CIBC sends its alerts to the Gmail you use here.</li>
            <li>Tap the button below and copy your script. It only works for your account; a new one replaces the old.</li>
            <li>Open script.google.com on a computer, choose New project, delete what's there and paste.</li>
            <li>Choose the <b>setup</b> function and press Run. Google asks you to allow Gmail access; allow it.</li>
          </ol>
          {!script ? (
            <Button className="mt-4" full disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make my script'}</Button>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              <textarea readOnly value={script} className={`${inputClass} font-mono text-[11px] h-48 py-2`} onFocus={e => e.target.select()} />
              <Button full onClick={() => copy(script)}>Copy script</Button>
              <p className="text-xs text-muted">Keep this script private: it lets anything holding it add alerts to your hub. You'll only see it once.</p>
            </div>
          )}
        </>
      )}
    </BottomSheet>
  )
}
