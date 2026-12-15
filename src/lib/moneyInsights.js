// Pure maths for Wealth · Insights: how spending is trending, not what it
// is this month (Expenses has the log, Budget has what's left). Every figure
// is personal spending only (isDiscretionary), the same rule Budget uses, so
// the pages never tell different stories. Integer cents throughout.
import { isDiscretionary } from './financeReconciliation'
import { EXPENSE_CATEGORIES } from './helpers'

const toCents = n => Math.round(Number(n || 0) * 100)
const fromCents = c => c / 100

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// "2026-12-14" → [2026, 11, 14] (month 0-based, like Date).
function parts(e) {
  const [y, m, d] = String(e.date).slice(0, 10).split('-').map(Number)
  return [y, m - 1, d]
}

function prevMonth(y, m) {
  return m === 0 ? [y - 1, 11] : [y, m - 1]
}

function daysIn(y, m) {
  return new Date(y, m + 1, 0).getDate()
}

// Personal spending in a month, optionally only up to a day of it.
function monthRows(expenses, y, m, uptoDay = null) {
  return expenses.filter(e => {
    if (!isDiscretionary(e)) return false
    const [ey, em, ed] = parts(e)
    return ey === y && em === m && (uptoDay == null || ed <= uptoDay)
  })
}

const total = rows => fromCents(rows.reduce((s, e) => s + toCents(e.amount), 0))

// The window to compare: in the current month, day 1 to today against the
// same days last month, so a half-finished month isn't compared with a full one.
function compareWindow(y, m, today) {
  const isCurrent = y === today.getFullYear() && m === today.getMonth()
  const [py, pm] = prevMonth(y, m)
  const day = isCurrent ? today.getDate() : null
  return { isCurrent, day, py, pm, prevDay: day == null ? null : Math.min(day, daysIn(py, pm)) }
}

export function compareToLastMonth(expenses, y, m, today = new Date()) {
  const w = compareWindow(y, m, today)
  const now = total(monthRows(expenses, y, m, w.day))
  const before = total(monthRows(expenses, w.py, w.pm, w.prevDay))
  return {
    now,
    before,
    diff: fromCents(toCents(now) - toCents(before)),
    partial: w.isCurrent,
    day: w.day,
    prevLabel: MONTHS[w.pm],
  }
}

// The selected month and the five before it, oldest first. The average
// leaves out a month still in progress, so it isn't dragged down.
export function lastMonths(expenses, y, m, today = new Date(), count = 6) {
  const out = []
  let [cy, cm] = [y, m]
  for (let i = 0; i < count; i++) {
    out.unshift({ y: cy, m: cm, label: MONTHS[cm], total: total(monthRows(expenses, cy, cm)) })
    ;[cy, cm] = prevMonth(cy, cm)
  }
  const isNow = r => r.y === today.getFullYear() && r.m === today.getMonth()
  const withData = out.filter(r => r.total > 0 && !isNow(r))
  const average = withData.length
    ? fromCents(Math.round(withData.reduce((s, r) => s + toCents(r.total), 0) / withData.length))
    : 0
  const max = Math.max(0, ...out.map(r => r.total))
  return { months: out, average, max }
}

function byCategory(rows) {
  const map = {}
  for (const e of rows) {
    const k = e.category || 'other'
    map[k] = (map[k] || 0) + toCents(e.amount)
  }
  return map
}

// Categories that moved most against last month (same window).
export function categoryChanges(expenses, y, m, today = new Date(), count = 3) {
  const w = compareWindow(y, m, today)
  const now = byCategory(monthRows(expenses, y, m, w.day))
  const before = byCategory(monthRows(expenses, w.py, w.pm, w.prevDay))
  return [...new Set([...Object.keys(now), ...Object.keys(before)])]
    .map(category => ({
      category,
      label: EXPENSE_CATEGORIES.find(c => c.value === category)?.label || category,
      now: fromCents(now[category] || 0),
      before: fromCents(before[category] || 0),
      diff: fromCents((now[category] || 0) - (before[category] || 0)),
    }))
    .filter(r => Math.abs(r.diff) >= 5)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, count)
}

// "Mapletri Supermarket", "Mapletri" and "Apple.com/bill" → one place each.
const NOISE = new Set([
  'com', 'ca', 'bill', 'inc', 'ltd', 'the', 'store', 'supermarket',
  'toronto', 'vaughan', 'woodbridge', 'mississauga', 'ottawa', 'trenton', 'uptown',
])
export function placeKey(note) {
  if (!note) return null
  const words = String(note)
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/\s+-\s+|\s+—\s+/)[0]
    .split(/[^a-z0-9']+/)
    .map(w => w.replace(/'/g, ''))
    .filter(w => w && !NOISE.has(w) && !/^\d+$/.test(w))
  return words.length ? words.slice(0, 2).join(' ') : null
}

// Where the money went this month, by place (from each expense's note).
export function topPlaces(expenses, y, m, count = 5) {
  const map = new Map()
  for (const e of monthRows(expenses, y, m)) {
    const key = placeKey(e.note)
    if (!key) continue
    const p = map.get(key) || { key, names: {}, cents: 0, count: 0 }
    p.cents += toCents(e.amount)
    p.count += 1
    // Shortest spelling used for the place reads best ("Mapletri").
    const name = String(e.note).replace(/\(.*?\)/g, '').split(/\s+-\s+|\s+—\s+/)[0].trim()
    p.names[name] = (p.names[name] || 0) + 1
    map.set(key, p)
  }
  return [...map.values()]
    .map(p => ({
      name: Object.keys(p.names).sort((a, b) => a.length - b.length)[0],
      total: fromCents(p.cents),
      count: p.count,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, count)
}

// Spending by day of the week over the three months ending with the selected
// one: enough weeks for a pattern, recent enough to still be true.
export function weekdaySpend(expenses, y, m, months = 3) {
  const keep = new Set()
  let [cy, cm] = [y, m]
  for (let i = 0; i < months; i++) {
    keep.add(`${cy}-${cm}`)
    ;[cy, cm] = prevMonth(cy, cm)
  }
  const cents = new Array(7).fill(0)
  for (const e of expenses) {
    if (!isDiscretionary(e)) continue
    const [ey, em, ed] = parts(e)
    if (!keep.has(`${ey}-${em}`)) continue
    const dow = (new Date(ey, em, ed).getDay() + 6) % 7 // Monday first
    cents[dow] += toCents(e.amount)
  }
  const days = cents.map((c, i) => ({ label: WEEKDAYS[i], short: WEEKDAYS[i].slice(0, 3), total: fromCents(c) }))
  const sum = cents.reduce((s, c) => s + c, 0)
  const top = days.reduce((a, b) => (b.total > a.total ? b : a), days[0])
  // Only call out a day when it clearly stands out: well above the average
  // day and ahead of the runner-up.
  const second = [...cents].sort((a, b) => b - a)[1]
  const standsOut = sum > 0 && toCents(top.total) >= 1.4 * (sum / 7) && toCents(top.total) >= 1.25 * second
  return { days, max: top.total, top: standsOut ? top : null }
}
