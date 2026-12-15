// Vision: where all of this is heading. Plain functions so the numbers
// can be checked without a browser (scripts/check-helpers.mjs), and so
// Budget's savings card and Vision's say the same thing.
import { parseDateLocal, toLocalISODate } from './bodyAnalysis.js'

/** The savings goal's name: what it is for, or "Emergency fund". */
export function savingsName(data) {
  const n = typeof data?.name === 'string' ? data.name.trim() : ''
  return n || 'Emergency fund'
}

/** Whole months from `today` to a 'YYYY-MM-DD' date, never below zero. */
export function monthsUntil(dateStr, today = new Date()) {
  const d = parseDateLocal(dateStr)
  if (!d) return null
  let m = (d.getFullYear() - today.getFullYear()) * 12 + (d.getMonth() - today.getMonth())
  if (d.getDate() < today.getDate()) m -= 1
  return Math.max(0, m)
}

/**
 * The savings goal as a plan: how far along it is and what a month it
 * takes to land on the goal date. Months left come from the stored goal
 * date, so the monthly amount moves as time passes; the old
 * timeline_months (frozen when the goal was saved) is only a fallback.
 */
export function savingsPlan(data, targetDate, today = new Date()) {
  const target = Number(data?.savings_target) || 0
  if (target <= 0) return null
  const saved = Math.max(0, Number(data?.saved_so_far) || 0)
  const remaining = Math.max(0, target - saved)
  const fromDate = targetDate ? monthsUntil(targetDate, today) : null
  const monthsLeft = fromDate ?? (Number(data?.timeline_months) || null)
  const reached = remaining <= 0
  // With under a month left, the whole remainder is this month's amount.
  const perMonth = reached || monthsLeft == null ? null : remaining / Math.max(1, monthsLeft)
  return {
    target,
    saved,
    remaining,
    ratio: Math.min(1, saved / target),
    monthsLeft,
    perMonth,
    reached,
    by: targetDate ? parseDateLocal(targetDate) : null,
  }
}

/**
 * Days in a row with at least one entry, counting back from today. A run
 * that ended yesterday is still alive (today isn't over), so it counts.
 * `dates` are 'YYYY-MM-DD' strings or Dates, in any order.
 */
export function runningStreak(dates, today = new Date()) {
  const days = new Set(dates.map(d => toLocalISODate(d)).filter(Boolean))
  const cursor = new Date(today)
  cursor.setHours(0, 0, 0, 0)
  const loggedToday = days.has(toLocalISODate(cursor))
  if (!loggedToday) cursor.setDate(cursor.getDate() - 1)
  let count = 0
  let since = null
  while (days.has(toLocalISODate(cursor))) {
    count += 1
    since = new Date(cursor)
    cursor.setDate(cursor.getDate() - 1)
  }
  return { days: count, since, loggedToday }
}

/** "since Tuesday", "since Dec 2", "since early November": when a streak started. */
export function sinceWords(date, today = new Date()) {
  if (!date) return ''
  const days = Math.round((today - date) / 86400000)
  if (days < 7) return `since ${date.toLocaleDateString('en-US', { weekday: 'long' })}`
  if (days < 30) return `since ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
  const month = date.toLocaleDateString('en-US', { month: 'long' })
  const part = date.getDate() <= 10 ? 'early' : date.getDate() <= 20 ? 'mid' : 'late'
  const year = date.getFullYear() !== today.getFullYear() ? ` ${date.getFullYear()}` : ''
  return `since ${part} ${month}${year}`
}

/** ISO week number: the "week 50" in "2026 · week 50". */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return { year: d.getUTCFullYear(), week: Math.ceil(((d - yearStart) / 86400000 + 1) / 7) }
}

/** "about 23 weeks away", "3 days away", "today", "2 weeks ago". */
export function countdown(dateStr, today = new Date()) {
  const d = parseDateLocal(dateStr)
  if (!d) return ''
  const t = new Date(today)
  t.setHours(0, 0, 0, 0)
  const days = Math.round((d - t) / 86400000)
  if (days === 0) return 'today'
  const n = Math.abs(days)
  const words = n < 14 ? `${n} day${n === 1 ? '' : 's'}`
    : n < 120 ? `about ${Math.round(n / 7)} weeks`
      : `about ${Math.round(n / 30.4)} months`
  return days > 0 ? `${words} away` : `${words} ago`
}

/** "Nov 2027": a month and year. */
export function monthYear(date) {
  return date ? date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : ''
}
