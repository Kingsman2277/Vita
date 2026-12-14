import { Children, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import { AppHeader, BottomSheet, Button, Card, EmptyState, ListRow, SectionHeader, StatTile, TagPill } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import { useWorkSort } from '../hooks/useWorkSort'
import { useConnections } from '../hooks/useConnections'
import { connectedIn, providerById, workNotesName } from '../lib/connectors'
import { formatCurrency, formatDate, getCategoryEmoji } from '../lib/helpers'
import {
  dayValue, historyFor, isoDay, isWork, matchClaims, nextPayAfter, parseClaims, sumCents, workStatus,
} from '../lib/workSort'

const WORK = '#34D399'
const PERSONAL = '#60A5FA'
const SWIPE_AT = 90 // px of drag that counts as a decision
const FLY_MS = 180

function shortDay(iso) {
  return new Date(dayValue(iso)).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
}

// workNotesName gives 'When I Work' (an app) or 'your work notes'. These turn
// it into the phrases the page uses.
const notesPhrase = name => (name.startsWith('your ') ? name : `your ${name} notes`) // "your When I Work notes"
const notesTitle = name => (name.startsWith('your ') ? 'Work notes' : `${name} notes`) // "When I Work notes"

// ---------------------------------------------------------------------------
// The card you swipe. Right = work, left = personal.

function SwipeCard({ item, hint, notes, leaving, onDecide }) {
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

  return (
    <div
      role="group"
      aria-label={`${item.note || 'Expense'}, ${formatCurrency(Number(item.amount))}. Swipe right for work, left for personal.`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className="absolute inset-0 bg-card rounded-card p-5 flex flex-col select-none cursor-grab active:cursor-grabbing"
      style={{
        touchAction: 'pan-y',
        transform: `translateX(${x}px) rotate(${x / 22}deg)`,
        transition: dragging ? 'none' : `transform ${FLY_MS}ms ease-out`,
        boxShadow: pull > 0.15 ? `inset 0 0 0 2px ${WORK}` : pull < -0.15 ? `inset 0 0 0 2px ${PERSONAL}` : 'none',
      }}
    >
      {/* Stamps that fade in as you drag */}
      <span className="absolute top-5 left-5 px-2.5 py-1 rounded-md text-sm font-bold border-2"
        style={{ color: WORK, borderColor: WORK, opacity: Math.max(0, pull), transform: 'rotate(-10deg)' }}>WORK</span>
      <span className="absolute top-5 right-5 px-2.5 py-1 rounded-md text-sm font-bold border-2"
        style={{ color: PERSONAL, borderColor: PERSONAL, opacity: Math.max(0, -pull), transform: 'rotate(10deg)' }}>PERSONAL</span>

      <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 pt-6">
        <span className="text-4xl" aria-hidden="true">{getCategoryEmoji(item.category)}</span>
        <p className="text-[40px] font-bold tracking-[-0.02em] tabular-nums text-fg leading-tight">{formatCurrency(Number(item.amount))}</p>
        <p className="text-[17px] font-semibold text-fg max-w-[26ch]">{item.note || 'No description'}</p>
        <p className="text-sm text-muted">{formatDate(item.date)}</p>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px]">
        {hint?.claim && (
          <p className="rounded-tile px-3 py-2 bg-[rgb(52_211_153/0.12)] text-fg">
            ✓ In {notes}: {shortDay(hint.claim.claimed_on)}{hint.claim.description ? ` · ${hint.claim.description}` : ''}
          </p>
        )}
        {hint?.history && (
          <p className="text-muted">
            You marked this place as work {hint.history.work} of {hint.history.total} time{hint.history.total > 1 ? 's' : ''}.
          </p>
        )}
        <p className="text-muted-2">Right now it's marked {work ? 'work' : 'personal'}.</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

export default function Sort() {
  const ws = useWorkSort()
  const { expenses, claims, pays, loading, error } = ws
  const { connections, loading: connLoading, connect } = useConnections()
  const [params, setParams] = useSearchParams()
  const [skipped, setSkipped] = useState([])
  const [leaving, setLeaving] = useState(null) // { id, dir }
  const [undo, setUndo] = useState([])
  const [sheet, setSheet] = useState(null)
  const [filter, setFilter] = useState('all')
  const [showAll, setShowAll] = useState(false)
  const busy = useRef(false)

  // Whatever the person uses for work notes (When I Work, another app, …).
  const workConn = connectedIn(connections, 'work')[0] || null
  const claimSource = (workConn && providerById(workConn.provider)?.claimSource) || 'work_notes'
  const notesName = workNotesName(connections)
  const notes = notesPhrase(notesName)

  const saveClaims = async rows => {
    await ws.addClaims(rows, claimSource)
    // First import with nothing connected: record the choice so it shows on
    // the Connections screen. A failure here shouldn't undo the save.
    if (!workConn && !connLoading) {
      try { await connect('work_notes') } catch { /* not critical */ }
    }
  }

  // Deep link: ?import=1 (e.g. /money/sort?import=1) opens the import sheet once.
  useEffect(() => {
    if (params.get('import') !== '1') return
    setSheet({ type: 'import' })
    const next = new URLSearchParams(params)
    next.delete('import')
    setParams(next, { replace: true })
  }, [params, setParams])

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

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-6 flex flex-col gap-4" style={{ paddingTop: 12 }}>
      <AppHeader title="Sort" caption={queue.length ? `${queue.length} to sort` : 'All sorted'} />
      {top && <p className="text-sm text-muted -mt-2">Swipe right for <span style={{ color: WORK }}>work</span>, left for <span style={{ color: PERSONAL }}>personal</span>.</p>}
      {error && <p className="text-sm text-danger">Couldn't load everything: {error}</p>}

      {/* Deck */}
      {top ? (
        <div>
          <div className="relative h-[380px]">
            {next && (
              <div className="absolute inset-0 bg-card rounded-card scale-[0.95] translate-y-3 opacity-60" aria-hidden="true" />
            )}
            <SwipeCard key={top.id} item={top} hint={hintFor(top)} notes={notes} leaving={leaving?.id === top.id ? leaving.dir : null} onDecide={decide} />
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-2 mt-4">
            <Button variant="secondary" onClick={() => decide('personal')} aria-label="Mark as personal">
              <span style={{ color: PERSONAL }}>← Personal</span>
            </Button>
            <Button variant="ghost" onClick={skip} aria-label="Skip for now">Skip</Button>
            <Button variant="secondary" onClick={() => decide('work')} aria-label="Mark as work">
              <span style={{ color: WORK }}>Work →</span>
            </Button>
          </div>
          {undo.length > 0 && (
            <button type="button" onClick={undoLast} className="mt-3 w-full text-center text-sm text-muted underline underline-offset-2">
              Undo {undo[undo.length - 1].item.note || 'last'}
            </button>
          )}
        </div>
      ) : (
        <Card>
          <EmptyState icon="✓" title="All sorted" desc="New expenses land here when they need a personal or work call." />
          {undo.length > 0 && <Button variant="ghost" full onClick={undoLast}>Undo last</Button>}
        </Card>
      )}

      {/* Work money */}
      <div className="grid grid-cols-2 gap-2">
        <StatTile icon="💼" label="Work money owed back" value={formatCurrency(owed)} sub={`${unclaimed.length + waiting.length + inPay.length} payments`} />
        <StatTile
          icon="⚠️"
          label="Not in your notes"
          value={formatCurrency(sumCents(unclaimed))}
          sub={unclaimed.length ? `${unclaimed.length} to add to ${notesName}` : 'Nothing missing'}
        />
      </div>

      <Card>
        <SectionHeader title="Work money" action={{ label: 'Add notes', onClick: () => setSheet({ type: 'import' }) }} />
        {claims.length === 0 && (
          <p className="text-sm text-muted mt-2">
            Paste {notes} and Vita matches each reimbursement to what you paid and to the payday it should land in.
          </p>
        )}

        {unclaimed.length > 0 && (
          <Group
            title="Paid for work, not in your notes yet"
            tone="attention"
            action={olderUnclaimed.length ? { label: `Paid back? (${olderUnclaimed.length})`, onClick: () => setSheet({ type: 'older' }) } : null}
          >
            {unclaimed.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </Group>
        )}
        {waiting.length > 0 && (
          <Group title="In your notes, waiting for payday">
            {waiting.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </Group>
        )}
        {inPayGroups.map(g => (
          <Group
            key={g.pay.day}
            title={`Should be in your ${shortDay(g.pay.day)} pay · ${formatCurrency(sumCents(g.items))}`}
            action={{ label: 'Got it', onClick: () => markBack(g.items, g.pay.day) }}
          >
            {g.items.map(w => <WorkRow key={w.id} w={w} onClick={() => setSheet({ type: 'work', item: w })} />)}
          </Group>
        ))}
        {unmatched.length > 0 && (
          <Group title="In your notes, but no matching payment found">
            {unmatched.map(c => (
              <ListRow
                key={c.id}
                icon="📝"
                title={c.description || 'Reimbursement'}
                meta={<span>{shortDay(c.claimed_on)} · maybe cash, another card, or an amount that differs</span>}
                amount={formatCurrency(Number(c.amount))}
                onClick={() => setSheet({ type: 'claim', item: c })}
              />
            ))}
          </Group>
        )}
        {back.length > 0 && (
          <p className="text-xs text-muted mt-3">{back.length} paid back ({formatCurrency(sumCents(back))}) in the last 4 months.</p>
        )}
      </Card>

      {/* Pay */}
      {payRows.length > 0 && (
        <Card>
          <SectionHeader title="Pay" />
          {payRows.map(p => (
            <ListRow
              key={p.id}
              icon="💵"
              title={shortDay(p.day)}
              meta={<span>{p.claimCount ? `Should include ${formatCurrency(p.claimTotal)} of work money (${p.claimCount})` : 'No work money noted for this pay'}</span>}
              amount={`+${formatCurrency(Number(p.amount))}`}
            />
          ))}
        </Card>
      )}

      {/* Recently sorted: one tap to flip */}
      <Card>
        <SectionHeader title="Sorted" action={{ label: showAll ? 'Show less' : 'Show all', onClick: () => setShowAll(v => !v) }} />
        <div className="flex gap-1.5 mt-2">
          {['all', 'work', 'personal'].map(f => (
            <button key={f} type="button" onClick={() => setFilter(f)}
              className={`h-8 px-3 rounded-full text-[13px] font-semibold ${filter === f ? 'bg-white-btn text-bg' : 'bg-card-2 text-fg-2'}`}>
              {f === 'all' ? 'All' : f === 'work' ? 'Work' : 'Personal'}
            </button>
          ))}
        </div>
        <div className="mt-1">
          {recentShown.length === 0 && <p className="text-sm text-muted py-3">Nothing here yet.</p>}
          {recentShown.map(e => (
            <div key={e.id} className="flex items-center gap-3 py-2.5 border-b border-divider last:border-b-0">
              <span className="w-9 h-9 shrink-0 rounded-[10px] bg-card-2 grid place-items-center">{getCategoryEmoji(e.category)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-fg truncate">{e.note || 'Expense'}</span>
                <span className="block text-xs text-muted">{shortDay(e.date)} · {formatCurrency(Number(e.amount))}</span>
              </span>
              <button
                type="button"
                onClick={() => flip(e)}
                aria-label={`Marked ${isWork(e) ? 'work' : 'personal'}. Tap to switch.`}
                className="shrink-0 h-8 px-3 rounded-full text-[13px] font-semibold"
                style={{ background: isWork(e) ? 'rgb(52 211 153 / 0.16)' : 'rgb(96 165 250 / 0.16)', color: isWork(e) ? WORK : PERSONAL }}
              >
                {isWork(e) ? 'Work' : 'Personal'}
              </button>
            </div>
          ))}
        </div>
      </Card>

      <ImportSheet open={sheet?.type === 'import'} onClose={() => setSheet(null)} onSave={saveClaims} existing={claims} onDelete={ws.deleteClaim} title={notesTitle(notesName)} />
      <WorkSheet open={sheet?.type === 'work'} w={sheet?.item} notes={notes} onClose={() => setSheet(null)} onBack={markBack} onFlip={async e => { await flip(e); setSheet(null) }} onUnback={async w => {
        try { await ws.setReimbursed([w.id], null); setSheet(null) } catch (err) { toast.error(err?.message || 'Could not save') }
      }} />
      <BottomSheet open={sheet?.type === 'older'} onClose={() => setSheet(null)} title="Already paid back?">
        {sheet?.type === 'older' && (
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-fg">
              {olderUnclaimed.length} work payments ({formatCurrency(sumCents(olderUnclaimed))}) have had a payday since, but aren't in your notes here.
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
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-fg">{sheet.item.description || 'Reimbursement'} · {formatCurrency(Number(sheet.item.amount))} on {shortDay(sheet.item.claimed_on)}</p>
            <p className="text-muted">Vita looks for a payment of exactly this amount from up to 45 days before the note. If you paid cash, used another card, or the note rounds the amount, it won't find one.</p>
            <Button variant="ghost" full onClick={async () => {
              try { await ws.deleteClaim(sheet.item.id); setSheet(null) } catch (err) { toast.error(err?.message || 'Could not delete') }
            }}>Delete this note</Button>
          </div>
        )}
      </BottomSheet>
    </div>
  )
}

const GROUP_LIMIT = 6

function Group({ title, tone, action, children }) {
  const [open, setOpen] = useState(false)
  const rows = Children.toArray(children)
  const hidden = open ? 0 : Math.max(0, rows.length - GROUP_LIMIT)
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <p className={`text-[13px] font-semibold ${tone === 'attention' ? 'text-accent' : 'text-fg-2'}`}>{title}</p>
        {action && (
          <button type="button" onClick={action.onClick} className="shrink-0 text-[13px] font-semibold text-[#34D399]">{action.label}</button>
        )}
      </div>
      <div className="mt-1">{hidden ? rows.slice(0, GROUP_LIMIT) : rows}</div>
      {rows.length > GROUP_LIMIT && (
        <button type="button" onClick={() => setOpen(v => !v)} className="mt-1 text-[13px] font-semibold text-muted underline underline-offset-2">
          {open ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </div>
  )
}

function WorkRow({ w, onClick }) {
  return (
    <ListRow
      icon={getCategoryEmoji(w.category)}
      title={w.note || 'Work expense'}
      meta={<span className="truncate">{shortDay(w.date)}{w.claim ? ` · noted ${shortDay(w.claim.claimed_on)}` : ''}</span>}
      amount={formatCurrency(Number(w.amount))}
      onClick={onClick}
    />
  )
}

function WorkSheet({ open, w, notes, onClose, onBack, onUnback, onFlip }) {
  if (!w) return <BottomSheet open={false} onClose={onClose} title="" />
  const s = w.status
  const words = {
    unclaimed: `You paid this for work, but it isn't in ${notes} yet. Add it there so it gets paid back.`,
    claimed: `It's in ${notes} (${shortDay(w.claim?.claimed_on || w.date)}). It should come back on your next payday.`,
    in_pay: `It's in your notes, and your ${s.pay ? shortDay(s.pay.day) : ''} pay has landed since, so it should be in there.`,
    back: `Paid back${w.reimbursed_on ? ` on ${shortDay(w.reimbursed_on)}` : ''}.`,
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={w.note || 'Work expense'}>
      <div className="flex flex-col gap-3">
        <p className="text-[28px] font-bold text-fg tabular-nums">{formatCurrency(Number(w.amount))}</p>
        <p className="text-sm text-muted">Paid {shortDay(w.date)}{w.claim?.description ? ` · note: ${w.claim.description}` : ''}</p>
        <p className="text-sm text-fg-2">{words[s.key]}</p>
        {s.key !== 'back'
          ? <Button full onClick={() => onBack([w], s.pay?.day || isoDay(new Date()))}>Got it back{s.pay ? ` in the ${shortDay(s.pay.day)} pay` : ''}</Button>
          : <Button variant="secondary" full onClick={() => onUnback(w)}>Not paid back yet</Button>}
        <Button variant="ghost" full onClick={() => onFlip(w)}>Actually personal</Button>
      </div>
    </BottomSheet>
  )
}

function ImportSheet({ open, onClose, onSave, existing, onDelete, title }) {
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
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          Copy the notes where you list what to reimburse (or export your timesheet as CSV) and paste below. Each line needs a date and an amount, like
          <span className="text-fg-2"> "Nov 29 U-Haul $154.47"</span>. A line with just a date applies to the lines under it.
        </p>
        <textarea
          value={text}
          onChange={e => { setText(e.target.value); read(e.target.value) }}
          placeholder={'Nov 29 – Hotel X\nU-Haul $154.47\nParking $20'}
          className="w-full bg-card-2 rounded-[12px] px-3.5 py-2.5 text-fg text-sm h-36"
        />
        <label className="text-sm text-fg-2">
          Or choose a CSV file <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={file} className="block mt-1 text-xs text-muted" />
        </label>

        {rows.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-fg-2">Found {rows.length}. Untick any that aren't reimbursements.</p>
            <div className="mt-1 max-h-56 overflow-y-auto">
              {rows.map((r, i) => (
                <label key={i} className="flex items-center gap-3 py-2 border-b border-divider last:border-b-0">
                  <input type="checkbox" checked={!off.has(i)} onChange={() => setOff(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })} />
                  <span className="flex-1 min-w-0 text-sm text-fg truncate">{shortDay(r.claimed_on)} · {r.description || 'Reimbursement'}</span>
                  <span className="text-sm font-bold text-fg tabular-nums">{formatCurrency(r.amount)}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        {text && rows.length === 0 && <p className="text-sm text-muted">No new lines with both a date and an amount yet.</p>}

        <Button full disabled={saving || rows.length - off.size === 0} onClick={save}>
          {saving ? 'Saving…' : `Add ${rows.length - off.size || ''} note${rows.length - off.size === 1 ? '' : 's'}`}
        </Button>

        {existing.length > 0 && (
          <details className="text-sm">
            <summary className="text-muted cursor-pointer">Saved notes ({existing.length})</summary>
            {existing.map(c => (
              <div key={c.id} className="flex items-center gap-3 py-2 border-b border-divider last:border-b-0">
                <span className="flex-1 min-w-0 text-fg truncate">{shortDay(c.claimed_on)} · {c.description || 'Reimbursement'}</span>
                <span className="font-bold tabular-nums">{formatCurrency(Number(c.amount))}</span>
                <button type="button" className="text-muted text-xs" onClick={() => onDelete(c.id)} aria-label="Delete note">Delete</button>
              </div>
            ))}
          </details>
        )}
      </div>
    </BottomSheet>
  )
}
