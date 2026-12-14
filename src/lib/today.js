// Pure helpers behind the Today screen (Warm Instrument, redesign step 2).
// No React and no Supabase here, so scripts/check-helpers.mjs can test them.
import { formatCurrency } from './helpers.js'

const MS_DAY = 86400000

// In a sentence, whole amounts read better without cents ("$1,650").
export function money(n) {
  const v = Number(n) || 0
  return Number.isInteger(Math.round(v * 100) / 100) ? formatCurrency(v).replace(/\.00$/, '') : formatCurrency(v)
}

function startOfDay(d) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/**
 * Where the month's spending stands against the calendar.
 *
 * The gauge shows *spent so far* (owner's decision, Dec 2026): the arc
 * fills as money goes out, and a tick marks where pace says you should
 * be by today. Under pace = the arc stops short of the tick.
 */
export function monthPace({ discretionary, spent, today = new Date() }) {
  const year = today.getFullYear()
  const month = today.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const day = today.getDate()
  const daysLeft = daysInMonth - day + 1 // today still counts

  if (!(discretionary > 0)) {
    return { ready: false, day, daysInMonth, daysLeft }
  }

  const left = discretionary - spent
  const spentRatio = Math.max(0, spent / discretionary)
  // Pace is where spending "should" be by the end of today.
  const paceRatio = day / daysInMonth
  const perDay = left > 0 ? left / daysLeft : 0

  let status
  if (left < 0) status = 'over'
  else if (spentRatio <= paceRatio - 0.1) status = 'under'
  else if (spentRatio <= paceRatio) status = 'on'
  else status = 'ahead'

  return { ready: true, left, spentRatio, paceRatio, perDay, status, day, daysInMonth, daysLeft }
}

export const PACE_LABEL = {
  under: 'under pace',
  on: 'on pace',
  ahead: 'spending a little fast',
  over: 'over budget',
}

/**
 * Bills from the recurring list that land in the next `within` days,
 * soonest first. `day_of_month` past the end of a short month lands on
 * its last day, as banks do.
 */
export function upcomingBills(recurring = [], today = new Date(), within = 21) {
  const t0 = startOfDay(today)
  const out = []
  for (const r of recurring) {
    const dom = Number(r.day_of_month)
    if (!dom) continue
    for (const offset of [0, 1]) {
      const y = t0.getFullYear()
      const m = t0.getMonth() + offset
      const last = new Date(y, m + 1, 0).getDate()
      const due = new Date(y, m, Math.min(dom, last))
      const days = Math.round((due - t0) / MS_DAY)
      if (days >= 0 && days <= within) {
        out.push({ ...r, due, days, amount: Number(r.amount) || 0 })
        break
      }
    }
  }
  return out.sort((a, b) => a.days - b.days || b.amount - a.amount)
}

export function inDays(n) {
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return `in ${n} days`
}

export function greeting(today = new Date()) {
  const h = today.getHours()
  if (h < 5) return 'Good evening'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

// "MONDAY 14 DECEMBER" in the mockup; the caps come from CSS small caps.
export function dateCaption(today = new Date()) {
  const weekday = today.toLocaleDateString('en-CA', { weekday: 'long' })
  const month = today.toLocaleDateString('en-CA', { month: 'long' })
  return `${weekday} ${today.getDate()} ${month}`
}

/**
 * How far from a start weight to the goal, as 0–1. Works for losing or
 * gaining. Null when there is nothing to measure.
 */
export function goalProgress(start, current, target) {
  const s = Number(start), c = Number(current), g = Number(target)
  if (![s, c, g].every(Number.isFinite) || s === g) return null
  return Math.min(1, Math.max(0, (s - c) / (s - g)))
}

/**
 * The plain-sentence summary at the top of Today: how Vita talks to you.
 * Each part is optional; only what the person has set up is mentioned.
 */
export function todaySentence({ pace, spentToday, nextBill, training }) {
  const parts = []

  if (pace?.ready) {
    const out = formatCurrency(spentToday)
    if (pace.status === 'over') {
      parts.push(`You're ${money(-pace.left)} over this month's spending money.`)
    } else if (spentToday <= 0) {
      parts.push(pace.status === 'ahead'
        ? 'Nothing out today, which helps: the month is running a little fast.'
        : `Nothing out today, and the month is ${PACE_LABEL[pace.status]}.`)
    } else if (pace.status === 'under') {
      parts.push(`Only ${out} out today and well under pace.`)
    } else if (pace.status === 'on') {
      parts.push(`${out} out today, right on pace.`)
    } else {
      parts.push(`${out} out today, and the month is running a little fast.`)
    }
  }

  if (nextBill) {
    // Bills come out of income before the spending money is worked out,
    // so "set aside" is only true once a budget exists.
    const lands = `${nextBill.name} of ${money(nextBill.amount)} lands ${inDays(nextBill.days)}`
    parts.push(pace?.ready ? `${lands} and is already set aside.` : `${lands}.`)
  }

  if (training) {
    if (training.rest) parts.push("It's a rest day, so go easy.")
    else if (training.done) parts.push('Training is done for today.')
    else if (training.label) parts.push(`${training.label} is on today.`)
  }

  return parts.join(' ')
}

/**
 * The month's spending as a line for the Today card: one point per day
 * from the 1st to today, x = share of the month gone, y = share of the
 * spending money used (capped at 1.15 so an overspend stays on the card).
 * `expenses` are rows with `date` (YYYY-MM-DD) and `amount`; pass only the
 * ones that count towards the budget.
 */
export function spendCurve(expenses = [], discretionary, today = new Date()) {
  if (!(discretionary > 0)) return []
  const y = today.getFullYear()
  const m = today.getMonth()
  const dim = new Date(y, m + 1, 0).getDate()
  const day = today.getDate()
  const perDay = new Array(day + 1).fill(0)
  for (const e of expenses) {
    const [ey, em, ed] = String(e.date || '').split('-').map(Number)
    if (ey === y && em === m + 1 && ed >= 1 && ed <= day) perDay[ed] += Number(e.amount) || 0
  }
  const pts = [[0, 0]]
  let sum = 0
  for (let d = 1; d <= day; d++) {
    sum += perDay[d]
    pts.push([d / dim, Math.min(1.15, sum / discretionary)])
  }
  return pts
}
