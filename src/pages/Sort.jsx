import { Children, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, ColorCard, Group, HandBox, Highlight, ListRow, SectionHeader, Sticky, Tape } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import { useWorkSort } from '../hooks/useWorkSort'
import { formatCurrency, formatDate, getCategoryEmoji } from '../lib/helpers'
import {
  dayValue, historyFor, isoDay, isWork, matchClaims, nextPayAfter, parseClaims, sumCents, workStatus,
} from '../lib/workSort'

// Sort (redesign D × C: notebook words, printed numbers, colour cards).
// The charge to sort is a paper card taped onto the page: swipe it right
// for work (sage) or left for personal (pen blue). What work owes you back
// sits on a pink sticky note; the work money, paydays and what you've
// sorted are lists on the paper's ruled lines.

const WORK = 'var(--wi-sage)'
const PERSONAL = 'var(--nb-pen)'
const SWIPE_AT = 90 // px of drag that counts as a decision
const FLY_MS = 180

function shortDay(iso) {
  return new Date(dayValue(iso)).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
}

// "$154.47" with the cents stepped back, for the big printed figures.
function Amount({ value }) {
  const [whole, cents] = formatCurrency(value).split('.')
  return <>{whole}{cents != null && <span className="text-[0.5em] tracking-normal opacity-85">.{cents}</span>}</>
}

// ---------------------------------------------------------------------------
// The card you swipe. Right = work, left = personal.

function SwipeCard({ item, hint, leaving, onDecide }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef(null)

  const down = e => {
    if (leaving) return
    start.current = { x: e.clientX, y: e.clientY }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = e => {
    if (!start.current) return
    setDx(e.clientX - start.current.x)
  }
  const up = () => {
    if (!start.current) return
    start.current = null
    setDragging(false)
    if (dx > SWIPE_AT) onDecide('work')
    else if (dx < -SWIPE_AT) onDecide('personal')
    else setDx(0)
  }

  const x = leaving ? (leaving === 'work' ? 640 : -640) : dx
  const pull = Math.max(-1, Math.min(1, x / SWIPE_AT))
  const work = isWork(item)
  const lean = pull > 0.15 ? WORK : pull < -0.15 ? PERSONAL : null

  return (
    <div
      role="group"
      aria-label={`${item.note || 'Expense'}, ${formatCurrency(Number(item.amount))}. Swipe right for work, left for personal.`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className="nb-card nb-card-paper !absolute inset-0 !p-5 flex flex-col select-none cursor-grab active:cursor-grabbing"
      style={{
        touchAction: 'pan-y',
        // A slight resting tilt, as if taped on by hand.
        transform: `translateX(${x}px) rotate(${x / 22 - 0.8}deg)`,
        transition: dragging ? 'none' : `transform ${FLY_MS}ms ease-out`,
        // The paper takes on the colour of the side you're pulling towards.
        background: lean ? `color-mix(in srgb, ${lean} ${Math.round(Math.abs(pull) * 9)}%, var(--wi-panel))` : undefined,
        boxShadow: lean ? `inset 0 0 0 2.5px ${lean}, var(--wi-shadow)` : undefined,
      }}
    >
      <Tape x="50%" tilt={-3} />

      {/* Stamps that fade in as you drag */}
      <span aria-hidden="true" className="absolute top-6 left-5 px-2 pt-0.5 rounded-[8px] border-[2.5px] nb-hand text-[30px] leading-none"
        style={{ color: WORK, borderColor: WORK, opacity: Math.max(0, pull), transform: 'rotate(-10deg)' }}>work</span>
      <span aria-hidden="true" className="absolute top-6 right-5 px-2 pt-0.5 rounded-[8px] border-[2.5px] nb-hand text-[30px] leading-none"
        style={{ color: PERSONAL, borderColor: PERSONAL, opacity: Math.max(0, -pull), transform: 'rotate(10deg)' }}>personal</span>

      <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 pt-6">
        <span className="text-[34px] leading-none mb-1" aria-hidden="true">{getCategoryEmoji(item.category)}</span>
        <p className="nb-figure text-[54px] text-fg tabular-nums"><Amount value={Number(item.amount)} /></p>
        <p className="text-[18px] font-semibold text-fg max-w-[26ch] mt-1">{item.note || 'No description'}</p>
        <p className="text-[14px] text-muted">{formatDate(item.date)}</p>
      </div>

      <div className="flex flex-col gap-2 text-[14px] pt-3 border-t-[1.5px] border-dashed border-pen-soft">
        {hint?.claim && (
          <p className="flex items-start gap-2 rounded-[12px] px-3 py-2 bg-sage-soft text-fg">
            <HandBox checked size={20} color={WORK} />
            <span>In your When I Work notes: {shortDay(hint.claim.claimed_on)}{hint.claim.description ? ` · ${hint.claim.description}` : ''}</span>
          </p>
        )}
        {hint?.history && (
          <p className="text-fg-2">
            You marked this place as work {hint.history.work} of {hint.history.total} time{hint.history.total > 1 ? 's' : ''}.
          </p>
        )}
        <p className="text-muted">
          Right now it's marked <span className="font-semibold" style={{ color: work ? WORK : PERSONAL }}>{work ? 'work' : 'personal'}</span>.
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

export default function Sort() {
  const ws = useWorkSort()
  const { expenses, claims, pays, loading, error } = ws
  const [skipped, setSkipped] = useState([])
  const [leaving, setLeaving] = useState(null) // { id, dir }
  const [undo, setUndo] = useState([])
  const [sheet, setSheet] = useState(null)
  const [filter, setFilter] = useState('all')
  const [showAll, setShowAll] = useState(false)
  const busy = useRef(false)

  const { byExpense, unmatched } = useMemo(() => matchClaims(expenses, claims), [expenses, claims])
  const sorted = useMemo(() => expenses.filter(e => e.sorted_at), [expenses])

  const queue = useMemo(() => {
    const todo = expenses.filter(e => !e.sorted_at)
    const later = new Set(skipped)
    return [...todo.filter(e => !later.has(e.id)), ...skipped.map(id => todo.find(e => e.id === id)).filter(Boolean)]
  }, [expenses, skipped])

  const top = queue[0]
  const next = queue[1]
  const hintFor = useCallback(e => e && ({ claim: byExpense.get(e.id), history: historyFor(e, sorted) }), [byExpense, sorted])

  const decide = useCallback(dir => {
    if (!top || busy.current) return
    busy.current = true
    const item = top
    setLeaving({ id: item.id, dir })
    setTimeout(async () => {
      try {
        const before = await ws.sortExpense(item, dir)
        setUndo(u => [...u.slice(-19), { item, before }])
        setSkipped(s => s.filter(id => id !== item.id))
      } catch (err) {
        toast.error(err?.message || 'Could not save that one')
      }
      setLeaving(null)
      busy.current = false
    }, FLY_MS)
  }, [top, ws])

  const skip = () => { if (top) setSkipped(s => [...s.filter(id => id !== top.id), top.id]) }

  const undoLast = async () => {
    const last = undo[undo.length - 1]
    if (!last) return
    setUndo(u => u.slice(0, -1))
    try { await ws.restore(last.item.id, last.before) } catch (err) { toast.error(err?.message || 'Could not undo') }
  }

  // Arrow keys on a keyboard do the same as a swipe.
  useEffect(() => {
    const onKey = e => {
      if (sheet || e.target.closest?.('input, textarea, select')) return
      if (e.key === 'ArrowRight') decide('work')
      else if (e.key === 'ArrowLeft') decide('personal')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide, sheet])

  // Work money ------------------------------------------------------------
  const today = new Date()
  const work = useMemo(() => sorted.filter(isWork).map(e => {
    const claim = byExpense.get(e.id)
    return { ...e, claim, status: workStatus(e, claim, pays, today) }
  }), [sorted, byExpense, pays]) // eslint-disable-line react-hooks/exhaustive-deps

  const unclaimed = work.filter(w => w.status.key === 'unclaimed')
  const waiting = work.filter(w => w.status.key === 'claimed')
  const inPay = work.filter(w => w.status.key === 'in_pay')
  const back = work.filter(w => w.status.key === 'back')
  const owed = sumCents([...unclaimed, ...waiting, ...inPay])
  // Unclaimed rows with a payday since: most of these were probably paid back
  // before Vita knew about them, so they can be cleared in one go.
  const olderUnclaimed = unclaimed.filter(w => {
    const p = nextPayAfter(w.date, pays)
    return p && dayValue(p.day) <= today.getTime()
  })
  const inPayGroups = useMemo(() => {
    const g = new Map()
    for (const w of inPay) {
      const k = w.status.pay.day
      if (!g.has(k)) g.set(k, { pay: w.status.pay, items: [] })
      g.get(k).items.push(w)
    }
    return [...g.values()].sort((a, b) => dayValue(b.pay.day) - dayValue(a.pay.day))
  }, [inPay])

  // Which claims each payday should carry.
  const payRows = useMemo(() => pays.map(p => {
    const day = isoDay(p.occurred_at)
    const mine = claims.filter(c => nextPayAfter(c.claimed_on, pays)?.id === p.id)
    return { ...p, day, claimTotal: sumCents(mine), claimCount: mine.length }
  }), [pays, claims])

  const markBack = async (items, day) => {
    try {
      await ws.setReimbursed(items.map(i => i.id), day)
      toast.success(items.length > 1 ? `${items.length} marked paid back` : 'Marked paid back')
      setSheet(null)
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }

  const markOlderBack = async () => {
    const byDay = new Map()
    for (const w of olderUnclaimed) {
      const day = nextPayAfter(w.date, pays).day
      if (!byDay.has(day)) byDay.set(day, [])
      byDay.get(day).push(w.id)
    }
    try {
      for (const [day, ids] of byDay) await ws.setReimbursed(ids, day)
      toast.success(`${olderUnclaimed.length} marked paid back`)
      setSheet(null)
    } catch (err) { toast.error(err?.message || 'Could not save') }
  }

  const flip = async e => {
    try { await ws.sortExpense(e, isWork(e) ? 'personal' : 'work') } catch (err) { toast.error(err?.message || 'Could not save') }
  }

  if (loading) return <div className="page-container"><SkeletonLoader count={4} height="h-28" /></div>

  const recent = sorted.filter(e => filter === 'all' || (filter === 'work' ? isWork(e) : !isWork(e)))
  const recentShown = showAll ? recent : recent.slice(0, 12)
  const owedCount = unclaimed.length + waiting.length + inPay.length

  return (
    <div className="page-container">
      <div>
        <AppHeader title="Sort" caption={queue.length ? `${queue.length} left to sort` : 'nothing to sort'} />
        {top && (
          <p className="text-[16px] leading-[1.55] text-fg-2 mt-3">
            Swipe right for <span className="font-bold" style={{ color: WORK }}>work</span>, left for <span className="font-bold" style={{ color: PERSONAL }}>personal</span>.
          </p>
        )}
        {error && <p className="text-[14px] text-danger mt-2">Couldn't load everything: {error}</p>}
      </div>

      {/* Deck */}
      {top ? (
        <div>
          <div className="relative h-[344px] mt-1">
            {next && (
              <div className="nb-card nb-card-paper !absolute inset-0 opacity-80" style={{ '--tilt': '2.2deg', translate: '0 8px', scale: '0.96' }} aria-hidden="true" />
            )}
            <SwipeCard key={top.id} item={top} hint={hintFor(top)} leaving={leaving?.id === top.id ? leaving.dir : null} onDecide={decide} />
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-2 mt-6">
            <Button variant="secondary" size="md" className="!px-2 whitespace-nowrap" onClick={() => decide('personal')} aria-label="Mark as personal">
              <span style={{ color: PERSONAL }}>← Personal</span>
            </Button>
            <Button variant="ghost" size="md" className="!px-3" onClick={skip} aria-label="Skip for now">Skip</Button>
            <Button variant="secondary" size="md" className="!px-2 whitespace-nowrap" style={{ borderColor: WORK }} onClick={() => decide('work')} aria-label="Mark as work">
              <span style={{ color: WORK }}>Work →</span>
            </Button>
          </div>
          {undo.length > 0 && (
            <button type="button" onClick={undoLast} className="mt-2 w-full min-h-11 text-center text-[15px] font-semibold text-pen underline decoration-pen-soft underline-offset-4 truncate">
              Undo {undo[undo.length - 1].item.note || 'last'}
            </button>
          )}
        </div>
      ) : (
        <ColorCard tone="sage" tilt={-0.8} className="text-center !py-7">
          <div className="flex justify-center"><HandBox checked size={40} color="var(--nb-on-sage)" /></div>
          <p className="nb-hand text-[36px] mt-2" style={{ color: 'inherit' }}>nice, all sorted</p>
          <p className="text-[15px] leading-relaxed mt-1.5 max-w-[32ch] mx-auto opacity-90">New expenses land here when they need a personal or work call.</p>
          {undo.length > 0 && <Button variant="secondary" size="md" className="mt-5" onClick={undoLast}>Undo last</Button>}
        </ColorCard>
      )}

      {/* Work money */}
      <section className="flex flex-col">
        <SectionHeader plain title="Work money" action={{ label: 'Add notes', onClick: () => setSheet({ type: 'import' }) }} />

        <Sticky tone="pink" tilt={-1.4} className="ml-2 mt-3 mb-2 w-[min(300px,90%)]">
          <p className="nb-hand text-[24px]" style={{ color: 'inherit' }}>owed back to you</p>
          <p className="nb-figure text-[44px] mt-1 tabular-nums"><Amount value={owed} /></p>
          <p className="text-[14px] font-semibold mt-1">{owedCount} payment{owedCount === 1 ? '' : 's'}</p>
          <div className="mt-2.5 pt-2 border-t-[1.5px] border-dashed border-current/30 text-[14px]">
            {unclaimed.length ? (
              <p><span className="font-bold tabular-nums">{formatCurrency(sumCents(unclaimed))}</span> not in your notes · {unclaimed.length} to add to When I Work</p>
            ) : (
              <p className="nb-hand text-[20px]" style={{ color: 'inherit' }}>nothing missing from your notes ✓</p>
            )}
          </div>
        </Sticky>

        {claims.length === 0 && (
          <p className="text-[15px] leading-relaxed text-muted mt-3">
            Paste your When I Work notes and Vita matches each reimbursement to what you paid and to the payday it should land in.
          </p>
        )}

        {unclaimed.length > 0 && (
          <WorkGroup
            title="Paid for work, not in your notes yet"
            tone="attention"
            action={olderUnclaimed.length ? { label: `Paid back? (${olderUnclaimed.length})`, onClick: () => setSheet({ type: 'older' }) } : null}
          >
            {unclaimed.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </WorkGroup>
        )}
        {waiting.length > 0 && (
          <WorkGroup title="In your notes, waiting for payday">
            {waiting.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </WorkGroup>
        )}
        {inPayGroups.map(g => (
          <WorkGroup
            key={g.pay.day}
            title={`Should be in your ${shortDay(g.pay.day)} pay · ${formatCurrency(sumCents(g.items))}`}
            action={{ label: 'Got it', onClick: () => markBack(g.items, g.pay.day) }}
          >
            {g.items.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </WorkGroup>
        ))}
        {unmatched.length > 0 && (
          <WorkGroup title="In your notes, but no matching payment found">
            {unmatched.map(c => (
              <ListRow
                key={c.id}
                divider={false}
                icon="📝"
                title={c.description || 'Reimbursement'}
                meta={<span className="truncate">{shortDay(c.claimed_on)} · maybe cash, another card, or an amount that differs</span>}
                amount={formatCurrency(Number(c.amount))}
                onClick={() => setSheet({ type: 'claim', item: c })}
              />
            ))}
          </WorkGroup>
        )}
        {back.length > 0 && (
          <p className="text-[14px] text-muted mt-3">{back.length} paid back ({formatCurrency(sumCents(back))}) in the last 4 months.</p>
        )}
      </section>

      {/* Pay */}
      {payRows.length > 0 && (
        <section>
          <SectionHeader title="Pay" />
          <Group>
            {payRows.map(p => (
              <ListRow
                key={p.id}
                divider={false}
                icon="💵"
                title={shortDay(p.day)}
                meta={<span className="truncate">{p.claimCount ? `Should include ${formatCurrency(p.claimTotal)} of work money (${p.claimCount})` : 'No work money noted for this pay'}</span>}
                amount={<span className="text-sage">+{formatCurrency(Number(p.amount))}</span>}
              />
            ))}
          </Group>
        </section>
      )}

      {/* Recently sorted: one tap to flip */}
      <section>
        <SectionHeader plain title="Sorted" action={{ label: showAll ? 'Show less' : 'Show all', onClick: () => setShowAll(v => !v) }} />
        <div className="flex gap-2 mt-2 mb-1">
          {['all', 'work', 'personal'].map(f => (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={`min-h-11 px-4 rounded-full border-[1.6px] border-pen text-[14px] font-bold ${filter === f ? 'bg-accent-fill text-white' : 'bg-card text-pen'}`}
              style={filter === f ? { boxShadow: '2px 2px 0 var(--nb-pen)' } : undefined}>
              {f === 'all' ? 'All' : f === 'work' ? 'Work' : 'Personal'}
            </button>
          ))}
        </div>
        {recentShown.length === 0 ? (
          <p className="text-[15px] text-muted py-3 border-b border-divider">Nothing here yet.</p>
        ) : (
          <Group>
            {recentShown.map(e => (
              <div key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="w-10 h-10 shrink-0 rounded-[12px] bg-card-2 grid place-items-center text-lg" aria-hidden="true">{getCategoryEmoji(e.category)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-medium text-fg truncate">{e.note || 'Expense'}</span>
                  <span className="block text-[14px] text-muted tabular-nums">{shortDay(e.date)} · {formatCurrency(Number(e.amount))}</span>
                </span>
                <button
                  type="button"
                  onClick={() => flip(e)}
                  aria-label={`Marked ${isWork(e) ? 'work' : 'personal'}. Tap to switch.`}
                  className="shrink-0 min-h-11 min-w-11 grid place-items-center"
                >
                  <span
                    className="h-8 px-3 grid place-items-center rounded-full border-[1.6px] text-[13px] font-bold"
                    style={isWork(e)
                      ? { background: 'var(--wi-sage-soft)', borderColor: WORK, color: WORK }
                      : { background: 'transparent', borderColor: PERSONAL, color: PERSONAL }}
                  >
                    {isWork(e) ? 'Work' : 'Personal'}
                  </span>
                </button>
              </div>
            ))}
          </Group>
        )}
      </section>

      <ImportSheet open={sheet?.type === 'import'} onClose={() => setSheet(null)} onSave={ws.addClaims} existing={claims} onDelete={ws.deleteClaim} />
      <WorkSheet open={sheet?.type === 'work'} w={sheet?.item} onClose={() => setSheet(null)} onBack={markBack} onFlip={async e => { await flip(e); setSheet(null) }} onUnback={async w => {
        try { await ws.setReimbursed([w.id], null); setSheet(null) } catch (err) { toast.error(err?.message || 'Could not save') }
      }} />
      <BottomSheet open={sheet?.type === 'older'} onClose={() => setSheet(null)} title="Already paid back?">
        {sheet?.type === 'older' && (
          <div className="flex flex-col gap-3 text-[15px]">
            <p className="text-fg">
              <span className="font-bold tabular-nums">{olderUnclaimed.length}</span> work payments (<span className="font-bold tabular-nums">{formatCurrency(sumCents(olderUnclaimed))}</span>) have had a payday since, but aren't in your notes here.
            </p>
            <p className="text-muted">
              If they were already paid back, Vita marks each one as back in the first pay after you paid it. Anything still owed, leave it and tap it on its own.
            </p>
            <Button full onClick={markOlderBack}>Mark all {olderUnclaimed.length} paid back</Button>
            <Button variant="ghost" full onClick={() => setSheet(null)}>Not now</Button>
          </div>
        )}
      </BottomSheet>
      <BottomSheet open={sheet?.type === 'claim'} onClose={() => setSheet(null)} title="Note with no matching payment">
        {sheet?.type === 'claim' && (
          <div className="flex flex-col gap-3 text-[15px]">
            <p className="nb-figure text-[40px] text-fg tabular-nums"><Amount value={Number(sheet.item.amount)} /></p>
            <p className="text-fg">{sheet.item.description || 'Reimbursement'} · noted {shortDay(sheet.item.claimed_on)}</p>
            <p className="text-muted">Vita looks for a payment of exactly this amount from up to 45 days before the note. If you paid cash, used another card, or the note rounds the amount, it won't find one.</p>
            <Button variant="ghost" full className="!text-danger" onClick={async () => {
              try { await ws.deleteClaim(sheet.item.id); setSheet(null) } catch (err) { toast.error(err?.message || 'Could not delete') }
            }}>Delete this note</Button>
          </div>
        )}
      </BottomSheet>
    </div>
  )
}

const GROUP_LIMIT = 6

// One group of work payments under the "Work money" heading: a printed
// label (highlighted when it needs you), then rows on the ruled lines.
function WorkGroup({ title, tone, action, children }) {
  const [open, setOpen] = useState(false)
  const rows = Children.toArray(children)
  const hidden = open ? 0 : Math.max(0, rows.length - GROUP_LIMIT)
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-divider">
        <p className="text-[14px] font-bold text-fg-2 leading-snug">
          {tone === 'attention' ? <Highlight tone="mustard">{title}</Highlight> : title}
        </p>
        {action && (
          <button type="button" onClick={action.onClick} className="shrink-0 min-h-11 -my-1.5 px-1 text-[15px] font-bold text-accent">{action.label}</button>
        )}
      </div>
      <Group>{hidden ? rows.slice(0, GROUP_LIMIT) : rows}</Group>
      {rows.length > GROUP_LIMIT && (
        <button type="button" onClick={() => setOpen(v => !v)} className="min-h-11 text-[14px] font-semibold text-pen underline decoration-pen-soft underline-offset-4">
          {open ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </div>
  )
}

function WorkRow({ w, onClick }) {
  return (
    <ListRow
      divider={false}
      icon={getCategoryEmoji(w.category)}
      title={w.note || 'Work expense'}
      meta={<span className="truncate">{shortDay(w.date)}{w.claim ? ` · noted ${shortDay(w.claim.claimed_on)}` : ''}</span>}
      amount={formatCurrency(Number(w.amount))}
      onClick={onClick}
    />
  )
}

const STATUS = {
  unclaimed: { label: 'Not in your notes', className: 'bg-mustard-soft text-mustard' },
  claimed: { label: 'Waiting for payday', className: 'bg-card-2 text-pen' },
  in_pay: { label: 'Should be in your pay', className: 'bg-accent-soft text-accent' },
  back: { label: 'Paid back', className: 'bg-sage-soft text-sage' },
}

function WorkSheet({ open, w, onClose, onBack, onUnback, onFlip }) {
  if (!w) return <BottomSheet open={false} onClose={onClose} title="" />
  const s = w.status
  const words = {
    unclaimed: "You paid this for work, but it isn't in your When I Work notes yet. Add it there so it gets paid back.",
    claimed: `It's in your When I Work notes (${shortDay(w.claim?.claimed_on || w.date)}). It should come back on your next payday.`,
    in_pay: `It's in your notes, and your ${s.pay ? shortDay(s.pay.day) : ''} pay has landed since, so it should be in there.`,
    back: `Paid back${w.reimbursed_on ? ` on ${shortDay(w.reimbursed_on)}` : ''}.`,
  }
  const chip = STATUS[s.key]
  return (
    <BottomSheet open={open} onClose={onClose} title={w.note || 'Work expense'}>
      <div className="flex flex-col gap-3">
        {chip && <span className={`self-start px-2.5 py-1 rounded-full text-[13px] font-bold ${chip.className}`}>{chip.label}</span>}
        <p className="nb-figure text-[44px] text-fg tabular-nums"><Amount value={Number(w.amount)} /></p>
        <p className="text-[14px] text-muted">Paid {shortDay(w.date)}{w.claim?.description ? ` · note: ${w.claim.description}` : ''}</p>
        <p className="text-[15px] leading-relaxed text-fg-2">{words[s.key]}</p>
        {s.key !== 'back'
          ? <Button full onClick={() => onBack([w], s.pay?.day || isoDay(new Date()))}>Got it back{s.pay ? ` in the ${shortDay(s.pay.day)} pay` : ''}</Button>
          : <Button variant="secondary" full onClick={() => onUnback(w)}>Not paid back yet</Button>}
        <Button variant="ghost" full onClick={() => onFlip(w)}>Actually personal</Button>
      </div>
    </BottomSheet>
  )
}

function ImportSheet({ open, onClose, onSave, existing, onDelete }) {
  const [text, setText] = useState('')
  const [rows, setRows] = useState([])
  const [off, setOff] = useState(new Set())
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (!open) { setText(''); setRows([]); setOff(new Set()) } }, [open])

  // Already-saved notes are skipped so pasting the same week twice is safe.
  const seen = useMemo(() => new Set(existing.map(c => `${c.claimed_on}|${Number(c.amount).toFixed(2)}`)), [existing])
  const read = t => {
    const parsed = parseClaims(t).filter(r => !seen.has(`${r.claimed_on}|${r.amount.toFixed(2)}`))
    setRows(parsed)
    setOff(new Set())
  }

  const file = async e => {
    const f = e.target.files?.[0]
    if (!f) return
    const t = await f.text()
    setText(t)
    read(t)
  }

  const save = async () => {
    const keep = rows.filter((_, i) => !off.has(i))
    setSaving(true)
    try {
      await onSave(keep)
      toast.success(`${keep.length} note${keep.length === 1 ? '' : 's'} added`)
      onClose()
    } catch (err) { toast.error(err?.message || 'Could not save') }
    setSaving(false)
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="When I Work notes">
      <div className="flex flex-col gap-3">
        <p className="text-[15px] leading-relaxed text-muted">
          Copy the notes where you list what to reimburse (or export your timesheet as CSV) and paste below. Each line needs a date and an amount, like
          <span className="text-fg-2 font-semibold"> "Nov 29 U-Haul $154.47"</span>. A line with just a date applies to the lines under it.
        </p>
        <textarea
          value={text}
          onChange={e => { setText(e.target.value); read(e.target.value) }}
          placeholder={'Nov 29 – Hotel X\nU-Haul $154.47\nParking $20'}
          className="w-full bg-card border-[1.5px] border-pen-soft focus:border-pen rounded-[12px] px-3.5 py-2.5 text-fg text-[15px] h-36"
        />
        <label className="text-[14px] font-semibold text-fg-2">
          Or choose a CSV file <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={file} className="block mt-1 min-h-11 text-[13px] font-normal text-muted" />
        </label>

        {rows.length > 0 && (
          <div>
            <p className="text-[14px] font-bold text-fg-2">Found {rows.length}. Untick any that aren't reimbursements.</p>
            <div className="mt-1 max-h-56 overflow-y-auto">
              {rows.map((r, i) => (
                <label key={i} className="flex items-center gap-3 min-h-12 py-1.5 border-b border-divider cursor-pointer">
                  <input type="checkbox" className="peer sr-only" checked={!off.has(i)} onChange={() => setOff(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })} />
                  <span className="shrink-0 rounded-[6px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pen">
                    <HandBox checked={!off.has(i)} size={24} />
                  </span>
                  <span className={`flex-1 min-w-0 text-[15px] truncate ${off.has(i) ? 'text-muted line-through' : 'text-fg'}`}>{shortDay(r.claimed_on)} · {r.description || 'Reimbursement'}</span>
                  <span className="text-[15px] font-bold text-fg tabular-nums">{formatCurrency(r.amount)}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        {text && rows.length === 0 && <p className="text-[14px] text-muted">No new lines with both a date and an amount yet.</p>}

        <Button full disabled={saving || rows.length - off.size === 0} onClick={save}>
          {saving ? 'Saving…' : `Add ${rows.length - off.size || ''} note${rows.length - off.size === 1 ? '' : 's'}`}
        </Button>

        {existing.length > 0 && (
          <details className="text-[15px]">
            <summary className="min-h-11 flex items-center text-pen font-semibold cursor-pointer">Saved notes ({existing.length})</summary>
            {existing.map(c => (
              <div key={c.id} className="flex items-center gap-3 py-1 border-b border-divider">
                <span className="flex-1 min-w-0 text-fg truncate">{shortDay(c.claimed_on)} · {c.description || 'Reimbursement'}</span>
                <span className="font-bold tabular-nums">{formatCurrency(Number(c.amount))}</span>
                <button type="button" className="min-h-11 px-2 text-muted text-[13px] font-semibold" onClick={() => onDelete(c.id)} aria-label="Delete note">Delete</button>
              </div>
            ))}
          </details>
        )}
      </div>
    </BottomSheet>
  )
}
