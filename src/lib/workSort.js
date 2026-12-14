// Pure logic for the Sort tab: personal vs work, matching work spending to
// the reimbursements noted in When I Work, and lining those up with paydays.
// `expenses.is_recurring` is the existing "work" flag.

const toCents = n => Math.round(Number(n || 0) * 100)
const DAY = 86400000

export const isWork = e => !!e.is_recurring

// 'YYYY-MM-DD' → local midnight timestamp (never parse it as UTC).
export function dayValue(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

export function isoDay(date) {
  const d = new Date(date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// "Uber ride (work)" → "Uber ride". Used when something is re-marked personal
// so the note doesn't keep saying work.
export function stripWorkTag(note) {
  if (!note) return note
  return note.replace(/\s*\((?:work(?: reimbursable)?)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim() || note
}

// A loose merchant key so "Michaels Woodbridge" sorted last month can suggest
// how to sort "Michaels Woodbridge" today.
export function merchantKey(note) {
  return String(note || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[0-9#*$.,—–-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(' ')
}

// How you sorted this merchant before: { work, total } over sorted rows.
export function historyFor(expense, sorted) {
  const key = merchantKey(expense.note)
  if (!key) return null
  let work = 0
  let total = 0
  for (const e of sorted) {
    if (e.id === expense.id || !e.sorted_at) continue
    if (merchantKey(e.note) !== key) continue
    total++
    if (isWork(e)) work++
  }
  return total ? { work, total } : null
}

// ---------------------------------------------------------------------------
// When I Work notes → claims

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// A date with no year belongs to the most recent year that doesn't put it
// more than a month in the future.
function withYear(month, day, year, today) {
  if (year) return new Date(year < 100 ? 2000 + year : year, month, day)
  const y = today.getFullYear()
  const guess = new Date(y, month, day)
  return guess.getTime() - today.getTime() > 31 * DAY ? new Date(y - 1, month, day) : guess
}

function findDate(line, today) {
  let m = line.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)
  if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3]), text: m[0] }
  m = line.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i)
  if (m) return { date: withYear(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], m[3] && +m[3], today), text: m[0] }
  m = line.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?\b/i)
  if (m) return { date: withYear(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1], m[3] && +m[3], today), text: m[0] }
  // Month/day, the way When I Work shows dates in Canada.
  m = line.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
  if (m && +m[1] <= 12 && +m[2] <= 31) return { date: withYear(+m[1] - 1, +m[2], m[3] && +m[3], today), text: m[0] }
  return null
}

// Dollar amounts: "$154.47", "154.47", "$100". Bare whole numbers are left
// alone so times, addresses and shift lengths aren't read as money.
const AMOUNT = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?|\b(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\b/g

/**
 * Turn pasted When I Work notes (or a CSV export) into claims.
 * A line with a date sets the date for the lines under it, so a pasted
 * shift with several receipts listed below it works.
 * Returns [{ claimed_on, amount, description }].
 */
export function parseClaims(text, today = new Date()) {
  const out = []
  let current = null
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/[“”"]/g, ' ').trim()
    if (!line) continue
    const found = findDate(line, today)
    if (found) current = found.date
    const amounts = [...line.matchAll(AMOUNT)]
    if (!amounts.length || !current) continue
    // Shift times ("4:30p to 12:10a") are not part of what was bought.
    let desc = line.replace(/\b\d{1,2}(?::\d{2})?(?:\s?(?:am|pm)|[ap])\b(?:\s*(?:to|-|–)\s*\d{1,2}(?::\d{2})?(?:\s?(?:am|pm)|[ap])\b)?/gi, ' ')
    if (found) desc = desc.replace(found.text, ' ')
    for (const a of amounts) desc = desc.replace(a[0], ' ')
    desc = desc.replace(/[,;|\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[-–—:\s]+|[-–—:\s]+$/g, '').slice(0, 140)
    for (const a of amounts) {
      const whole = (a[1] || a[3]).replace(/,/g, '')
      const cents = a[2] || a[4] || '00'
      const amount = Number(`${whole}.${cents}`)
      if (!(amount > 0) || amount > 20000) continue
      out.push({ claimed_on: isoDay(current), amount, description: desc || null })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Matching

/**
 * Pair each claim with the payment it pays back: same amount to the cent,
 * paid between 3 days after and 45 days before the claim date. Each payment
 * and each claim is used at most once; the closest date wins.
 * Returns { byExpense: Map(expenseId → claim), unmatched: claim[] }.
 */
export function matchClaims(expenses, claims) {
  const byExpense = new Map()
  const unmatched = []
  const used = new Set()
  const ordered = [...claims].sort((a, b) => dayValue(a.claimed_on) - dayValue(b.claimed_on))
  for (const c of ordered) {
    const cc = toCents(c.amount)
    const cd = dayValue(c.claimed_on)
    let best = null
    let bestScore = Infinity
    for (const e of expenses) {
      if (used.has(e.id) || toCents(e.amount) !== cc) continue
      const gap = (cd - dayValue(e.date)) / DAY // days from paying to claiming
      if (gap < -3 || gap > 45) continue
      // Prefer rows already marked work, then the nearest date.
      const score = Math.abs(gap) + (isWork(e) ? 0 : 100)
      if (score < bestScore) { best = e; bestScore = score }
    }
    if (best) { used.add(best.id); byExpense.set(best.id, c) } else unmatched.push(c)
  }
  return { byExpense, unmatched }
}

// First payday strictly after a day. `pays` are money hub rows with occurred_at.
export function nextPayAfter(iso, pays) {
  const t = dayValue(iso)
  return [...pays]
    .map(p => ({ ...p, day: isoDay(p.occurred_at) }))
    .filter(p => dayValue(p.day) > t)
    .sort((a, b) => dayValue(a.day) - dayValue(b.day))[0] || null
}

/**
 * Where each work payment stands:
 *   back      you marked it paid back
 *   in_pay    it's in your When I Work notes and a payday has passed since
 *   claimed   it's in your notes, payday still to come
 *   unclaimed you paid it for work but it isn't in your notes
 */
export function workStatus(expense, claim, pays, today = new Date()) {
  if (expense.reimbursed_on) return { key: 'back', pay: null }
  if (!claim) return { key: 'unclaimed', pay: null }
  const pay = nextPayAfter(claim.claimed_on, pays)
  if (pay && dayValue(pay.day) <= today.getTime()) return { key: 'in_pay', pay }
  return { key: 'claimed', pay: null }
}

export function sumCents(items) {
  return items.reduce((s, i) => s + toCents(i.amount), 0) / 100
}
