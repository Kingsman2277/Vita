import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, ColorCard, Group, Highlight, SectionHeader, SegmentedControl, Sticky } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import { useMoneyHub } from '../hooks/useMoneyHub'
import { formatCurrency } from '../lib/helpers'
import {
  accountOf, billsLeft, buildFlags, cardOwing, categoryLabel, gmailScript, knownBusinesses,
  MONEY_CATEGORIES_IN, MONEY_CATEGORIES_OUT, monthFlows, nextBill, owedCandidates, owedLeft, owedTotals,
  runningBalance, safeToSpend, settleOwed, originLabel,
} from '../lib/moneyHub'

// Wealth · Hub (redesign D × C). What is safe to spend on a taped-in
// orange card, the chequing balance and card owing as small cards, any
// flags as handwritten notes, money owed to you on a pink sticky, and the
// live CIBC feed on the ruled lines.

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
  return new Date(ts).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }).replace('.', '')
}

function Amount({ value }) {
  // Cents step back.
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}<span className="text-[0.42em] tracking-normal opacity-85">.{cents}</span></>
}

function Stat({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] font-semibold opacity-85 truncate">{label}</p>
      <p className="text-[17px] font-bold tabular-nums truncate">{value}</p>
    </div>
  )
}

function SafeCard({ safe, flows, bills, live, onOpen }) {
  const over = safe < 0
  return (
    <ColorCard
      tone="orange"
      tilt={-1}
      as="button"
      onClick={onOpen}
      aria-label={`${over ? 'Over by' : 'Safe to spend'} ${formatCurrency(Math.abs(safe))}. Tap for how it's worked out.`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="nb-kicker">{over ? 'Over by' : 'Safe to spend'}</p>
        {live}
      </div>
      <p className="nb-figure text-[58px] mt-1.5"><Amount value={Math.abs(safe)} /></p>
      <p className="nb-hand text-[19px] font-semibold mt-1" style={{ color: 'inherit' }}>
        {over ? 'bills and the card are more than the balance' : 'after bills and the card are paid'}
      </p>
      <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-dashed border-current/40">
        <Stat label="In this month" value={`+${formatCurrency(flows.in)}`} />
        <Stat label="Out" value={`−${formatCurrency(flows.out)}`} />
        <Stat label={`Bills (${bills.items.length})`} value={formatCurrency(bills.total)} />
      </div>
    </ColorCard>
  )
}

function Tile({ tone, kicker, figure, sub, tilt, onClick, label }) {
  return (
    <ColorCard tone={tone} tilt={tilt} tapeTilt={tilt * 3} as="button" onClick={onClick} aria-label={label} className="!p-4">
      <p className="text-[12px] font-bold truncate">{kicker}</p>
      <p className="nb-figure text-[30px] mt-1.5 whitespace-nowrap">{figure}</p>
      {sub && <p className="text-[12.5px] font-medium mt-1 line-clamp-2">{sub}</p>}
    </ColorCard>
  )
}

function OwedNote({ info, onAdd, onOpen }) {
  return (
    <Sticky tone="pink" tilt={1.2} className="ml-3 w-[min(330px,94%)]">
      <div id="owed" className="flex items-baseline justify-between gap-3">
        <p className="nb-hand text-[26px]" style={{ color: 'inherit' }}>Still owed to you</p>
        <button type="button" onClick={onAdd} className="shrink-0 text-[14px] font-bold underline underline-offset-2 min-h-[36px]">+ Add</button>
      </div>
      <p className="nb-figure text-[34px] mt-0.5">
        <Amount value={info.total} />
        {info.otherCurrency > 0 && <span className="text-[13px] font-semibold tracking-normal"> + {info.otherCurrency} in another currency</span>}
      </p>
      {Object.keys(info.byBusiness).length > 1 && (
        <p className="text-[13px] font-medium mt-1">
          {Object.entries(info.byBusiness).map(([b, v]) => `${b} ${formatCurrency(v)}`).join(' · ')}
        </p>
      )}
      {info.open.length === 0 && <p className="nb-hand text-[20px] mt-1" style={{ color: 'inherit' }}>nothing outstanding. nice.</p>}
      <div className="mt-1.5">
        {info.open.map(o => (
          <button
            key={o.id}
            type="button"
            onClick={() => onOpen(o)}
            className="w-full flex items-baseline justify-between gap-3 py-1.5 text-left border-t border-dashed border-current/30"
          >
            <span className="min-w-0">
              <span className="nb-hand text-[21px] font-semibold block truncate" style={{ color: 'inherit' }}>{o.who}</span>
              <span className="text-[12.5px] font-medium block truncate opacity-85">
                {o.business || 'Other'}{o.what ? ` · ${o.what}` : ''}{o.due_on ? ` · due ${shortDate(o.due_on)}` : ''}
              </span>
              {Number(o.paid_amount) > 0 && (
                <span className="text-[12.5px] font-semibold block opacity-85">paid {formatCurrency(o.paid_amount)} of {formatCurrency(o.amount)} so far</span>
              )}
            </span>
            <span className="shrink-0 text-[15px] font-bold tabular-nums">
              {!o.currency || o.currency === 'CAD' ? formatCurrency(owedLeft(o)) : `${o.currency} ${owedLeft(o).toFixed(2)}`}
            </span>
          </button>
        ))}
      </div>
    </Sticky>
  )
}

// ---------------------------------------------------------------------------
// Swipe on a feed row, like the Sort card. Right = "looks right" (confirms
// Vita's category and business, and teaches it). Left = a tray of quick
// actions. A short tap still opens the full edit sheet.

const CONFIRM_AT = 80 // px right that confirms
const TRAY = 216 // px the action tray takes on the right
const OPEN_AT = 60 // px left that opens the tray

function SwipeRow({ open, onOpen, onClose, canConfirm, onConfirm, actions, children }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef(null)
  const moved = useRef(false)
  const base = open ? -TRAY : 0

  useEffect(() => { if (!open && !dragging) setDx(0) }, [open, dragging])

  const down = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    start.current = { x: e.clientX, y: e.clientY, locked: null }
    moved.current = false
  }
  const move = e => {
    const st = start.current
    if (!st) return
    const mx = e.clientX - st.x
    const my = e.clientY - st.y
    // Decide once whether this is a sideways swipe or a page scroll.
    if (!st.locked) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      st.locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
      if (st.locked === 'x') { setDragging(true); e.currentTarget.setPointerCapture?.(e.pointerId) }
    }
    if (st.locked !== 'x') return
    moved.current = true
    let next = base + mx
    if (!canConfirm && next > 0) next = next / 4 // nothing to confirm: resist
    setDx(Math.max(-TRAY - 40, Math.min(140, next)))
  }
  const up = () => {
    const st = start.current
    start.current = null
    if (!st || st.locked !== 'x') return
    setDragging(false)
    if (canConfirm && dx > CONFIRM_AT) { setDx(0); onClose(); onConfirm(); return }
    if (dx < -OPEN_AT) { setDx(-TRAY); onOpen(); return }
    setDx(0); onClose()
  }
  // Swallow the click that ends a drag, so a swipe doesn't open the sheet.
  const click = e => {
    if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; return }
    if (open) { e.preventDefault(); e.stopPropagation(); onClose() }
  }

  const x = dragging ? dx : base
  const confirmPull = Math.max(0, Math.min(1, x / CONFIRM_AT))

  return (
    <div className="relative overflow-hidden">
      {/* Behind the row, left side: the confirm stamp */}
      {canConfirm && (
        <div aria-hidden="true" className="absolute inset-y-0 left-0 flex items-center pl-4 pr-8"
          style={{ background: 'var(--nb-sage)', color: 'var(--nb-on-sage)', width: Math.max(0, x) + 'px', opacity: Math.min(1, confirmPull + 0.2) }}>
          <span className="nb-hand text-[22px] font-semibold whitespace-nowrap">✓ looks right</span>
        </div>
      )}
      {/* Behind the row, right side: quick actions */}
      <div className="absolute inset-y-0 right-0 flex" style={{ width: TRAY }} aria-hidden={!open}>
        {actions.map(a => (
          <button
            key={a.key}
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={a.onClick}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 text-[13px] font-bold"
            style={{ background: `var(--nb-${a.tone})`, color: `var(--nb-on-${a.tone})` }}
          >
            <span className="text-[18px] leading-none" aria-hidden="true">{a.icon}</span>
            {a.label}
          </button>
        ))}
      </div>
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={click}
        className="relative bg-bg select-none"
        style={{ transform: `translateX(${x}px)`, transition: dragging ? 'none' : 'transform 180ms ease-out', touchAction: 'pan-y' }}
      >
        {children}
      </div>
    </div>
  )
}

function FeedRow({ t, accounts, onClick }) {
  const review = t.needs_review
  const guess = !review && t.auto_sorted === 'guess'
  const isIn = t.direction === 'in'
  const cat = categoryLabel(t.category)
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 py-3 text-left min-h-[56px]">
      <span aria-hidden="true" className={`w-8 shrink-0 text-center nb-hand text-[26px] leading-none ${review ? 'text-accent' : isIn ? 'text-sage' : 'text-pen'}`}>
        {review ? '?' : isIn ? '↓' : '↑'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold text-fg truncate">
          {review ? <Highlight>Alert to sort</Highlight> : t.merchant || (isIn ? 'Money in' : 'Spending')}
        </span>
        <span className="block mt-0.5 text-[13.5px] text-muted truncate">
          {cat ? `${cat} · ` : ''}{t.business ? `${t.business} · ` : ''}{shortDate(t.occurred_at)} · {originLabel(t, accounts)}
          {review && t.subject ? ` · ${t.subject}` : ''}
        </span>
      </span>
      <span className="shrink-0 flex flex-col items-end">
        <span className={`text-[16px] font-bold tabular-nums ${review ? 'text-accent' : isIn ? 'text-sage' : 'text-fg'}`}>
          {review ? 'Sort →' : `${isIn ? '+' : '−'}${formatCurrency(t.amount)}`}
        </span>
        {guess && <span className="nb-hand text-[16px] leading-none text-accent">check?</span>}
      </span>
    </button>
  )
}

export default function MoneyHub() {
  const hub = useMoneyHub()
  const { accounts, transactions, owed, recurring, connected, loading, lastEvent } = hub
  const [, tick] = useState(0)
  const [sheet, setSheet] = useState(null) // {type, item}
  const [swipeOpen, setSwipeOpen] = useState(null) // id of the row showing its quick actions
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

  // Quick actions from a swipe. Each one confirms the row, so Vita learns it.
  const quickSave = async (t, updates, msg) => {
    try {
      await hub.updateTransaction(t.id, { ...updates, auto_sorted: null })
      toast.success(msg)
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }
  const confirmTx = t => quickSave(t, {}, `${t.merchant || 'Entry'}: ${categoryLabel(t.category) || 'sorted'} ✓`)
  const businesses = knownBusinesses(transactions, owed)
  const cardItem = card || { kind: 'credit_card', name: 'CIBC Credit Card' }

  const live = (
    <span className="flex items-center gap-1.5 text-[12px] font-semibold opacity-90 shrink-0">
      <span className={`w-2 h-2 rounded-full ${connected ? 'bg-current' : 'bg-current/50'} ${pulse ? 'animate-ping' : ''}`} />
      {connected ? `Live · ${updated || 'waiting'}` : 'Manual'}
    </span>
  )

  return (
    <div className="page-container">
      <AppHeader caption="Wealth" title="Money hub" />

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[3fr_2fr] md:items-start md:gap-6">
        <div className="flex flex-col gap-5 min-w-0">
          {chequing ? (
            <SafeCard safe={safe} flows={flows} bills={bills} live={live} onOpen={() => setSheet({ type: 'safe' })} />
          ) : (
            <ColorCard tone="paper" tilt={-0.6} className="text-center">
              <p className="nb-kicker text-muted">Live balance</p>
              <p className="nb-hand text-[34px] mt-1">Start your live balance</p>
              <p className="text-[15px] leading-relaxed text-muted mt-1 mb-5 max-w-[34ch] mx-auto">
                Type what your CIBC chequing shows right now. Every alert after that moves it up or down.
              </p>
              <Button size="md" onClick={() => setSheet({ type: 'account', item: { kind: 'chequing', name: 'CIBC Chequing' } })}>
                Set starting balance
              </Button>
            </ColorCard>
          )}

          <div className="grid grid-cols-2 gap-3.5">
            {chequing && (
              <Tile
                tone="black"
                tilt={0.8}
                kicker={chequing.name}
                figure={<Amount value={balance} />}
                sub={`From ${formatCurrency(chequing.starting_balance)} on ${shortDate(chequing.starting_at)}`}
                label={`${chequing.name} balance ${formatCurrency(balance)}. Tap to reset the starting balance.`}
                onClick={() => setSheet({ type: 'account', item: chequing })}
              />
            )}
            <Tile
              tone="mustard"
              tilt={-1.2}
              kicker="Card owing"
              figure={owing == null ? 'Add card' : <Amount value={owing} />}
              sub={upcoming ? `${upcoming.name} ${formatCurrency(upcoming.amount)} on the ${upcoming.day_of_month}th` : 'Purchases add, payments take off'}
              label={owing == null ? 'Add your credit card' : `Credit card owing ${formatCurrency(owing)}`}
              onClick={() => setSheet({ type: 'account', item: cardItem })}
            />
          </div>

          {flags.length > 0 && (
            <ul className="flex flex-col gap-1">
              {flags.map(f => (
                <li key={f.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (f.tx) setSheet({ type: 'match', item: f.tx })
                      else if (f.key === 'review' || f.key === 'guesses') document.getElementById('feed')?.scrollIntoView({ behavior: 'smooth' })
                    }}
                    className="w-full flex items-start gap-2.5 text-left py-1"
                  >
                    <span aria-hidden="true" className={`nb-hand text-[24px] leading-none mt-0.5 ${f.tone === 'attention' ? 'text-accent' : 'text-pen'}`}>
                      {f.tone === 'attention' ? '!' : '→'}
                    </span>
                    <span className="nb-hand text-[21px] leading-snug">
                      {f.tone === 'attention' ? <Highlight tone="mustard">{f.text}</Highlight> : f.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-5 min-w-0">
          <OwedNote
            info={owedInfo}
            onAdd={() => setSheet({ type: 'owed', item: null })}
            onOpen={o => setSheet({ type: 'owed', item: o })}
          />
        </div>
      </div>

      <section id="feed" className="flex flex-col">
        <SectionHeader title="Money in & out" action={{ label: 'Add', onClick: () => setSheet({ type: 'tx', item: null }) }} />
        {feed.length > 0 && (
          <p className="nb-hand text-[18px] text-muted -mt-1 mb-1">swipe → looks right · ← quick changes</p>
        )}
        {feed.length === 0 ? (
          <p className="nb-hand text-[21px] text-muted py-3">
            {connected ? 'waiting for your first CIBC alert…' : 'connect your CIBC alerts below and each purchase shows up here within minutes'}
          </p>
        ) : (
          <Group>
            {feed.map(t => (
              <SwipeRow
                key={t.id}
                open={swipeOpen === t.id}
                onOpen={() => setSwipeOpen(t.id)}
                onClose={() => setSwipeOpen(o => (o === t.id ? null : o))}
                canConfirm={!t.needs_review && t.auto_sorted === 'guess'}
                onConfirm={() => confirmTx(t)}
                actions={[
                  { key: 'cat', icon: '🏷️', label: 'Category', tone: 'black', onClick: () => { setSwipeOpen(null); setSheet({ type: 'pick-cat', item: t }) } },
                  { key: 'biz', icon: '💼', label: 'Business', tone: 'mustard', onClick: () => { setSwipeOpen(null); setSheet({ type: 'pick-biz', item: t }) } },
                  { key: 'del', icon: '🗑️', label: 'Delete', tone: 'orange', onClick: () => { setSwipeOpen(null); setSheet({ type: 'delete', item: t }) } },
                ]}
              >
                <FeedRow t={t} accounts={accounts} onClick={() => setSheet({ type: 'tx', item: t })} />
              </SwipeRow>
            ))}
          </Group>
        )}
      </section>

      <ColorCard tone="paper" tilt={0.5} tape={false}>
        <p className="nb-hand text-[28px]">{connected ? 'CIBC alerts are connected' : 'Connect CIBC alerts'}</p>
        <p className="text-[14.5px] leading-relaxed text-muted mt-1">
          {connected
            ? `Emails: last sync ${timeAgo(connected.last_used_at) || 'not yet'}. Texts: ${connected.phone_token_hash ? `last one ${timeAgo(connected.phone_last_used_at) || 'not yet'}` : 'not set up'}.`
            : 'Zapier or a small Google script sends each CIBC alert email here. It takes a few minutes, and Vita never sees your bank login.'}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {connected && !connected.phone_token_hash && (
            <Button variant="primary" size="md" full onClick={() => setSheet({ type: 'connect', mode: 'iphone' })}>Send CIBC texts from my iPhone</Button>
          )}
          <Button variant={connected ? 'secondary' : 'primary'} size="md" full onClick={() => setSheet({ type: 'connect' })}>
            {connected ? 'Keys and setup' : 'Connect alerts'}
          </Button>
        </div>
      </ColorCard>

      <AccountSheet open={sheet?.type === 'account'} item={sheet?.item} onClose={close} hub={hub} />
      <OwedSheet open={sheet?.type === 'owed'} item={sheet?.item} onClose={close} hub={hub} />
      <MatchSheet open={sheet?.type === 'match'} t={sheet?.item} owed={owed} onClose={close} hub={hub} />
      <TxSheet open={sheet?.type === 'tx'} item={sheet?.item} onClose={close} hub={hub} accounts={accounts} businesses={businesses} />
      <QuickPick
        open={sheet?.type === 'pick-cat'}
        title={sheet?.item ? `Category · ${sheet.item.merchant || 'entry'}` : ''}
        options={(sheet?.item?.direction === 'in' ? MONEY_CATEGORIES_IN : MONEY_CATEGORIES_OUT).map(c => ({ value: c.value, label: c.label }))}
        current={sheet?.item?.category}
        onPick={v => { const t = sheet.item; close(); quickSave(t, { category: v }, `${t.merchant || 'Entry'} → ${categoryLabel(v)}`) }}
        onClose={close}
      />
      <QuickPick
        open={sheet?.type === 'pick-biz'}
        title={sheet?.item ? `Business · ${sheet.item.merchant || 'entry'}` : ''}
        options={[{ value: '', label: PERSONAL }, ...businesses.map(b => ({ value: b, label: b }))]}
        current={sheet?.item?.business || ''}
        onPick={v => { const t = sheet.item; close(); quickSave(t, { business: v || null }, `${t.merchant || 'Entry'} → ${v || PERSONAL}`) }}
        onClose={close}
        footer="Another business? Tap the entry and type it in."
      />
      <BottomSheet open={sheet?.type === 'delete'} onClose={close} title="Delete this entry?">
        {sheet?.item && (
          <div className="flex flex-col gap-3">
            <p className="text-[15px] text-fg-2">
              {sheet.item.merchant || 'Entry'} · {sheet.item.direction === 'in' ? '+' : '−'}{formatCurrency(sheet.item.amount)} · {shortDate(sheet.item.occurred_at)}
            </p>
            <Button full onClick={async () => {
              const t = sheet.item
              close()
              try { await hub.deleteTransaction(t.id); toast.success('Deleted') } catch (err) { toast.error(err?.message || 'Could not delete') }
            }}>Delete</Button>
            <Button variant="ghost" full onClick={close}>Keep it</Button>
          </div>
        )}
      </BottomSheet>
      <ConnectSheet open={sheet?.type === 'connect'} startMode={sheet?.mode} onClose={close} hub={hub} />
      <BottomSheet open={sheet?.type === 'safe'} onClose={close} title="Safe to spend">
        <div className="flex flex-col gap-2 text-[15px]">
          <Row label="Chequing balance" value={balance == null ? '—' : formatCurrency(balance)} />
          <Row label={`Bills still to come this month (${bills.items.length})`} value={`−${formatCurrency(bills.total)}`} />
          <Row label="Credit card owing" value={`−${formatCurrency(owing || 0)}`} />
          <div className="border-t-2 border-pen pt-2 mt-1"><Row label="Safe to spend" value={safe == null ? '—' : formatCurrency(safe)} bold /></div>
          <p className="nb-hand text-[19px] text-muted mt-2">bills come from your recurring list on the Budget tab</p>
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
  const [last4, setLast4] = useState('')
  useEffect(() => {
    if (open) { setAmount(item?.id ? String(item.starting_balance) : ''); setName(item?.name || ''); setLast4(item?.card_last4 || '') }
  }, [open, item])
  const isCard = item?.kind === 'credit_card'
  const save = async e => {
    e.preventDefault()
    try {
      await hub.saveAccount({ id: item?.id, kind: item?.kind, name: name || item?.name, starting_balance: amount, card_last4: last4 })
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
        <input className={inputClass} value={last4} onChange={e => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" pattern="[0-9]{4}" placeholder="Card ending (last 4 digits)" aria-label="Card ending" />
        <p className="text-xs text-muted -mt-1">CIBC texts name only the card's last 4 digits; this sends them to the right account.</p>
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
        {item && Number(item.paid_amount) > 0 && (
          <p className="text-sm text-muted">Paid {formatCurrency(item.paid_amount)} so far · {formatCurrency(owedLeft(item))} left</p>
        )}
        {item && <Button variant="secondary" full onClick={paid}>Mark as paid</Button>}
      </form>
    </BottomSheet>
  )
}

function TxSheet({ open, item, onClose, hub, accounts, businesses }) {
  const blank = { amount: '', direction: 'out', merchant: '', category: '', business: '', account_id: accounts.find(a => a.kind === 'chequing')?.id || '' }
  const [f, setF] = useState(blank)
  useEffect(() => {
    if (!open) return
    setF(item
      ? { amount: item.amount ? String(item.amount) : '', direction: item.direction, merchant: item.merchant || '', category: item.category || '', business: item.business || '', account_id: item.account_id || '' }
      : blank)
  }, [open, item]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }))
  const save = async e => {
    e.preventDefault()
    const row = {
      amount: Number(f.amount),
      direction: f.direction,
      merchant: f.merchant || null,
      // Left blank on a new entry, Vita picks the category itself.
      category: f.category || null,
      business: f.business && f.business !== PERSONAL ? f.business : null,
      account_id: f.account_id || null,
    }
    try {
      // Saving confirms the category and business; Vita learns them for this merchant.
      if (item) await hub.updateTransaction(item.id, { ...row, category: row.category || 'other', needs_review: false, auto_sorted: null })
      else await hub.addTransaction({ ...row, occurred_at: new Date().toISOString() })
      toast.success('Saved')
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }
  const remove = async () => {
    try { await hub.deleteTransaction(item.id); onClose() } catch (err) { toast.error(err?.message || 'Could not delete') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={item?.needs_review ? 'Sort this alert' : item?.auto_sorted === 'guess' ? 'Check this one' : item ? 'Edit' : 'Add money in or out'}>
      <form onSubmit={save} className="flex flex-col gap-3">
        {item?.subject && <p className="text-sm text-muted">Alert: {item.subject}</p>}
        {item?.auto_sorted === 'guess' && !item?.needs_review && (
          <p className="text-sm text-muted">Vita guessed the category{item.business ? ' and business' : ''}. Fix anything that's wrong and save; next time it sorts this place the same way.</p>
        )}
        <div className="flex bg-seg-track rounded-[12px] p-1">
          {['out', 'in'].map(d => (
            <button key={d} type="button" onClick={() => setF(s => ({ ...s, direction: d, category: s.direction === d ? s.category : '' }))}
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
        <select className={inputClass} value={f.category} onChange={set('category')} aria-label="Category">
          <option value="">{item ? 'Category' : 'Category (Vita picks if blank)'}</option>
          {(f.direction === 'in' ? MONEY_CATEGORIES_IN : MONEY_CATEGORIES_OUT).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <input className={inputClass} value={f.business} onChange={set('business')} list="vita-businesses" placeholder="Business (leave blank if personal)" />
        <datalist id="vita-businesses">
          {businesses.map(b => <option key={b} value={b} />)}
        </datalist>
        <Button type="submit" full>{item?.auto_sorted === 'guess' ? 'Looks right · Save' : 'Save'}</Button>
        {item && <Button variant="ghost" full onClick={remove}>Delete</Button>}
      </form>
    </BottomSheet>
  )
}

function ConnectSheet({ open, startMode, onClose, hub }) {
  const [mode, setMode] = useState('zapier')
  const [script, setScript] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!open) { setScript(''); setKey('') } else setMode(startMode || 'zapier') }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ingest-bank-alert`
  const host = (() => { try { return new URL(url).host } catch { return '' } })()
  const make = async () => {
    setBusy(true)
    try {
      const token = mode === 'iphone' ? await hub.createPhoneToken() : await hub.createToken()
      if (mode !== 'script') setKey(token)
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
        options={[{ value: 'iphone', label: 'iPhone texts' }, { value: 'zapier', label: 'Zapier' }, { value: 'script', label: 'Google script' }]}
      />
      {mode === 'iphone' ? (
        <>
          <p className="mt-4 text-sm text-fg-2">Your iPhone forwards each CIBC text (from 242226) to Vita the moment it arrives. Texts that match an email alert count once.</p>
          <ol className="mt-3 text-sm text-fg-2 flex flex-col gap-2 list-decimal pl-5">
            <li>In Contacts, save <b>242226</b> as a new contact called <b>CIBC Alerts</b>.</li>
            <li>Tap the button below to make your phone key. Copy the address and the key as you need them.</li>
            <li>Open <b>Shortcuts</b>, go to <b>Automation</b>, tap <b>+</b>, then <b>Message</b>.</li>
            <li>Next to <b>Sender</b>, tap Choose and pick CIBC Alerts. Select <b>Run Immediately</b>, tap Next, then <b>New Blank Automation</b>.</li>
            <li>Add the action <b>Get Contents of URL</b> and paste the address as the URL.</li>
            <li>Tap the arrow to show more. Set Method to <b>POST</b>.</li>
            <li>Under Headers, tap Add new header. Key: <b>X-Vita-Key</b>. Value: paste your key.</li>
            <li>Set Request Body to <b>JSON</b>. Add a new <b>Text</b> field. Key: <b>sms</b>. For the value, pick <b>Shortcut Input</b>, tap it, and choose <b>Content</b>.</li>
            <li>Tap Done. Your next CIBC text shows up here by itself.</li>
          </ol>
          {!key ? (
            <Button className="mt-4" full disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make my phone key'}</Button>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              <p className="text-xs text-muted">Address (URL)</p>
              <input readOnly value={url} className={`${inputClass} font-mono text-[11px]`} onFocus={e => e.target.select()} />
              <Button full variant="secondary" onClick={() => copy(url)}>Copy address</Button>
              <p className="text-xs text-muted mt-2">Phone key (header value)</p>
              <input readOnly value={key} className={`${inputClass} font-mono text-[11px]`} onFocus={e => e.target.select()} />
              <Button full onClick={() => copy(key)}>Copy key</Button>
              <p className="text-xs text-muted">Keep this key private: anything holding it can add alerts to your hub. You'll only see it once. A new phone key replaces this one; your Zapier key stays as it is.</p>
            </div>
          )}
        </>
      ) : mode === 'zapier' ? (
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

// One-tap chooser used by the swipe actions.
// "Is this PhotoboothTO paying the $307?" Asked once per payment that might
// settle money owed to you. Linking it also tags the payment with that
// business, so Vita knows this payer next time.
function MatchSheet({ open, t, owed, onClose, hub }) {
  const candidates = useMemo(() => (t ? owedCandidates({ ...t, owed_checked: false }, owed) : []), [t, owed])
  const [pick, setPick] = useState(null)
  const [busy, setBusy] = useState(false)
  // Pre-pick only a confident match; otherwise you tap the one it's for.
  useEffect(() => { if (open) setPick(candidates[0]?.score >= 2 ? candidates[0].owed.id : null) }, [open, t]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null
  const chosen = candidates.find(c => c.owed.id === pick)
  const amount = Number(t.amount)
  const short = chosen && Math.round(amount * 100) < Math.round(chosen.left * 100)
  const rest = chosen ? chosen.left - amount : 0

  const answer = async mode => {
    setBusy(true)
    try {
      if (mode === 'none') {
        await hub.updateTransaction(t.id, { owed_checked: true })
        toast.success('Got it, not money owed')
      } else {
        const o = chosen.owed
        await hub.updateOwed(o.id, settleOwed(o, amount, mode))
        await hub.updateTransaction(t.id, {
          owed_id: o.id,
          owed_checked: true,
          business: o.business || t.business || null,
          category: !t.category || t.category === 'other' ? 'transfer_in' : t.category,
          auto_sorted: null,
        })
        toast.success(mode === 'part' ? `${formatCurrency(rest)} still owed by ${o.who}` : `${o.who}: paid ✓`)
      }
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
    setBusy(false)
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={`${formatCurrency(amount)} came in`}>
      <div className="flex flex-col gap-3">
        <p className="text-[15px] text-fg-2">
          {t.merchant ? `From ${t.merchant}` : 'Money in'} · {shortDate(t.occurred_at)}. {chosen ? 'Is this what it\'s for?' : 'Tap what it\'s for.'}
        </p>
        <div className="flex flex-col gap-2">
          {candidates.map(c => {
            const on = c.owed.id === pick
            return (
              <button
                key={c.owed.id}
                type="button"
                onClick={() => setPick(c.owed.id)}
                aria-pressed={on}
                className={`w-full flex items-baseline justify-between gap-3 text-left px-3.5 py-2.5 rounded-[12px] border-[1.5px] ${on ? 'bg-white-btn text-bg border-transparent' : 'bg-card-2 text-fg border-divider'}`}
              >
                <span className="min-w-0">
                  <span className="text-[15px] font-semibold block truncate">{c.owed.business || c.owed.who}</span>
                  <span className="text-[12.5px] block truncate opacity-80">{c.owed.what || c.owed.who}</span>
                </span>
                <span className="shrink-0 text-[15px] font-bold tabular-nums">{formatCurrency(c.left)}</span>
              </button>
            )
          })}
        </div>
        {chosen && short ? (
          <>
            <Button full disabled={busy} onClick={() => answer('full')}>Paid in full · we agreed on {formatCurrency(amount)}</Button>
            <Button variant="secondary" full disabled={busy} onClick={() => answer('part')}>Part payment · {formatCurrency(rest)} still owed</Button>
          </>
        ) : chosen ? (
          <Button full disabled={busy} onClick={() => answer('full')}>Yes, that's paid</Button>
        ) : null}
        <Button variant="ghost" full disabled={busy} onClick={() => answer('none')}>Not for any of these</Button>
      </div>
    </BottomSheet>
  )
}

function QuickPick({ open, title, options, current, onPick, onClose, footer }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-wrap gap-2">
        {options.map(o => {
          const on = (current ?? '') === o.value
          return (
            <button
              key={o.value || 'none'}
              type="button"
              onClick={() => onPick(o.value)}
              className={`min-h-[44px] px-4 rounded-full text-[15px] font-semibold border-[1.5px] ${on ? 'bg-white-btn text-bg border-transparent' : 'bg-card-2 text-fg border-divider'}`}
              aria-pressed={on}
            >
              {o.label}
            </button>
          )
        })}
      </div>
      {footer && <p className="text-xs text-muted mt-3">{footer}</p>}
    </BottomSheet>
  )
}
