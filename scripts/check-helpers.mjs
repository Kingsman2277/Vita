// Quick assertions for the shared formatters. No test runner in this project
// yet — run with `npm run check:helpers`.
import assert from 'node:assert/strict'
import { formatCurrency, formatDate } from '../src/lib/helpers.js'
import { goalProgress, monthPace, spendCurve, upcomingBills } from '../src/lib/today.js'
import { computePace, paceNote, RATE_WINDOW_DAYS } from '../src/lib/bodyAnalysis.js'
import { countdown, isoWeek, monthsUntil, runningStreak, savingsName, savingsPlan, sinceWords } from '../src/lib/vision.js'
import { matchClaims, merchantKey, parseClaims, stripWorkTag, workStatus } from '../src/lib/workSort.js'

const cases = []
const check = (name, fn) => {
  try { fn(); cases.push(['ok', name]) }
  catch (err) { cases.push(['FAIL', `${name} — ${err.message}`]) }
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }

check('currency: always two decimals', () => {
  assert.equal(formatCurrency(220.9), '$220.90')
  assert.equal(formatCurrency(1069.05), '$1,069.05')
  assert.equal(formatCurrency(19), '$19.00')
})
check('currency: negatives and zero', () => {
  assert.equal(formatCurrency(-42.18), '-$42.18')
  assert.equal(formatCurrency(0), '$0.00')
})
check('currency: non-numeric falls back to zero', () => {
  assert.equal(formatCurrency(undefined), '$0.00')
  assert.equal(formatCurrency(null), '$0.00')
  assert.equal(formatCurrency(NaN), '$0.00')
})
check('date: relative days', () => {
  assert.equal(formatDate(shift(0)), 'Today')
  assert.equal(formatDate(shift(-1)), 'Yesterday')
  assert.equal(formatDate(shift(1)), 'Tomorrow')
})
check('date: weekday form inside the current year', () => {
  const y = new Date().getFullYear()
  const sample = formatDate(`${y}-03-14`)
  assert.match(sample, /^(Today|Yesterday|Tomorrow|[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2})$/, `got "${sample}"`)
})
check('date: year shown outside the current year', () => {
  assert.equal(formatDate('2027-02-23'), 'Feb 23, 2027')
})
check('date: parsed as local, not UTC', () => {
  assert.equal(formatDate('2027-02-23'), 'Feb 23, 2027')
  assert.equal(formatDate('2027-01-01'), 'Jan 1, 2027')
})
check('date: garbage in, empty string out', () => {
  assert.equal(formatDate(''), '')
  assert.equal(formatDate(null), '')
  assert.equal(formatDate('not-a-date'), '')
})

// --- Sort tab: When I Work notes and matching -------------------------------
const today = new Date(2026, 11, 14)
check('claims: date line then receipts under it', () => {
  const got = parseClaims('Nov 29 - Hotel X\nU-Haul $154.47\nGas 30.00', today)
  assert.deepEqual(got.map(c => [c.claimed_on, c.amount]), [['2026-11-29', 154.47], ['2026-11-29', 30]])
  assert.equal(got[0].description, 'U-Haul')
})
check('claims: times and addresses are not money', () => {
  const got = parseClaims('Dec 4, 4:30p to 12:10a, 340 Yonge Street — parking $10', today)
  assert.deepEqual(got.map(c => c.amount), [10])
  const shift = parseClaims('Dec 12 - shift 4:30p to 12:10a, cables $64.10', today)[0]
  assert.equal(shift.description, 'shift cables')
  assert.equal(parseClaims('Dec 4 a parking spot $12', today)[0].claimed_on, '2026-12-04')
})
check('claims: no year → most recent past year', () => {
  assert.equal(parseClaims('Dec 30 parking $20', today)[0].claimed_on, '2026-12-30')
  assert.equal(parseClaims('Feb 3 parking $20', today)[0].claimed_on, '2026-02-03')
  assert.equal(parseClaims('2026-11-24, Uber, 39.04', today)[0].claimed_on, '2026-11-24')
  assert.equal(parseClaims('11/24 Uber $39.04', today)[0].claimed_on, '2026-11-24')
})
check('claims: amount with no date is skipped', () => {
  assert.deepEqual(parseClaims('U-Haul $154.47', today), [])
})
check('match: same cents, nearest work row wins, used once', () => {
  const expenses = [
    { id: 'a', amount: 154.47, date: '2026-11-29', is_recurring: true },
    { id: 'b', amount: 154.47, date: '2026-10-01', is_recurring: true },
    { id: 'c', amount: 20, date: '2026-12-09', is_recurring: false },
  ]
  const { byExpense, unmatched } = matchClaims(expenses, [
    { claimed_on: '2026-11-30', amount: 154.47 },
    { claimed_on: '2026-12-10', amount: 20 },
    { claimed_on: '2026-12-10', amount: 99.99 },
  ])
  assert.equal(byExpense.get('a').amount, 154.47)
  assert.equal(byExpense.has('b'), false)
  assert.equal(byExpense.get('c').amount, 20)
  assert.deepEqual(unmatched.map(c => c.amount), [99.99])
})
check('status: claimed then a payday passes → in that pay', () => {
  const pays = [{ occurred_at: '2026-12-11T05:00:00Z' }]
  const e = { id: 'a', amount: 1, date: '2026-12-01' }
  assert.equal(workStatus(e, null, pays, today).key, 'unclaimed')
  assert.equal(workStatus(e, { claimed_on: '2026-12-02' }, pays, today).key, 'in_pay')
  assert.equal(workStatus(e, { claimed_on: '2026-12-12' }, pays, today).key, 'claimed')
  assert.equal(workStatus({ ...e, reimbursed_on: '2026-12-11' }, null, pays, today).key, 'back')
})
check('notes: "(work)" comes off when marked personal', () => {
  assert.equal(stripWorkTag('Uber ride (work)'), 'Uber ride')
  assert.equal(merchantKey('Michaels Woodbridge'), merchantKey('MICHAELS woodbridge (work)'))
})

// ─── Today screen (redesign step 2) ───
const dec14 = new Date(2026, 11, 14, 9, 41)
check('pace: the mockup month is under pace with $129 a day', () => {
  // $2,600 of spending money, $269.41 spent by day 14 of 31.
  const p = monthPace({ discretionary: 2600, spent: 269.41, today: dec14 })
  assert.equal(p.status, 'under')
  assert.equal(p.daysLeft, 18)
  assert.equal(Math.round(p.perDay), 129)
  assert.ok(p.spentRatio < p.paceRatio)
})
check('pace: spending past the tick is ahead, past the total is over', () => {
  assert.equal(monthPace({ discretionary: 1000, spent: 600, today: dec14 }).status, 'ahead')
  const over = monthPace({ discretionary: 1000, spent: 1200, today: dec14 })
  assert.equal(over.status, 'over')
  assert.equal(over.perDay, 0)
})
check('pace: no budget means not ready', () => {
  assert.equal(monthPace({ discretionary: 0, spent: 50, today: dec14 }).ready, false)
})
check('bills: next due date, short months clamp to the last day', () => {
  const bills = upcomingBills([
    { name: 'Rent', amount: 1650, day_of_month: 1 },
    { name: 'Phone', amount: 55, day_of_month: 20 },
    { name: 'Gym', amount: 30, day_of_month: 31 },
  ], dec14, 21)
  assert.deepEqual(bills.map(b => [b.name, b.days]), [['Phone', 6], ['Gym', 17], ['Rent', 18]])
  const feb = upcomingBills([{ name: 'Gym', amount: 30, day_of_month: 31 }], new Date(2027, 1, 20), 21)
  assert.equal(feb[0].due.getDate(), 28)
})
check('goal progress: 192 → 178, now 184.5 is 54%', () => {
  assert.equal(Math.round(goalProgress(192, 184.5, 178) * 100), 54)
  assert.equal(goalProgress(192, 190, 192), null)
  assert.equal(goalProgress(150, 155, 160), 0.5) // gaining works too
})
check('weight rate: last 4 weeks only', () => {
  assert.equal(RATE_WINDOW_DAYS, 28)
  // Eight weeks: gaining 1 lb a week for the first four, then losing
  // 1 lb a week for the last four. Only the losing stretch counts.
  const day = n => { const d = new Date(2026, 9, 19); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
  const logs = []
  for (let i = 0; i <= 28; i += 2) logs.push({ date: day(i), weight: 180 + i / 7 })
  for (let i = 30; i <= 56; i += 2) logs.push({ date: day(i), weight: 184 - (i - 28) / 7 })
  const pace = computePace(logs, { target_weight: 170 }, new Date(2026, 11, 14))
  assert.ok(Math.abs(pace.slopePerDay * 7 + 1) < 0.01, `rate ${pace.slopePerDay * 7}`)
  assert.equal(pace.status, 'green')
})
check('weight rate: one weigh-in in 4 weeks is not a trend', () => {
  const pace = computePace([{ date: '2026-10-01', weight: 190 }, { date: '2026-12-14', weight: 185 }], { target_weight: 178 }, new Date(2026, 11, 14))
  assert.equal(pace.status, 'unknown')
})

check('weight rate: shown without a goal, same number as with one', () => {
  const logs = [{ date: '2026-11-20', weight: 188 }, { date: '2026-12-04', weight: 186.5 }, { date: '2026-12-14', weight: 185 }]
  const today = new Date(2026, 11, 14)
  const none = computePace(logs, {}, today)
  const blank = computePace(logs, { target_weight: null }, today)
  const goal = computePace(logs, { target_weight: 178 }, today)
  assert.equal(none.status, 'unknown')
  assert.ok(none.slopePerDay < 0)
  assert.equal(blank.status, 'unknown') // a cleared goal is not a goal of 0
  assert.equal(none.slopePerDay, goal.slopePerDay)
  assert.equal(goal.reached, false)
})

check('weight goal: reached is a flag, not a label', () => {
  const pace = computePace([{ date: '2026-12-10', weight: 180 }, { date: '2026-12-14', weight: 177.5 }], { target_weight: 178 }, new Date(2026, 11, 14))
  assert.equal(pace.reached, true)
  assert.equal(pace.status, 'green')
  const gain = computePace([{ date: '2026-12-10', weight: 150 }, { date: '2026-12-14', weight: 156 }], { target_weight: 155 }, new Date(2026, 11, 14))
  assert.equal(gain.reached, true)
  const notYet = computePace([{ date: '2026-12-10', weight: 186 }, { date: '2026-12-14', weight: 185 }], { target_weight: 178 }, new Date(2026, 11, 14))
  assert.equal(notYet.reached, false)
})

check('spend curve: one point a day, this month only', () => {
  const pts = spendCurve([
    { date: '2026-12-01', amount: 100 }, { date: '2026-12-01', amount: 50 },
    { date: '2026-12-03', amount: 200 }, { date: '2026-11-30', amount: 999 },
    { date: '2026-12-20', amount: 999 },
  ], 1000, new Date(2026, 11, 3))
  assert.equal(pts.length, 4)
  assert.deepEqual(pts[1], [1 / 31, 0.15])
  assert.deepEqual(pts[3], [3 / 31, 0.35])
  assert.deepEqual(spendCurve([], 0), [])
})

check('savings: monthly amount comes from the goal date, not the frozen timeline', () => {
  const today = new Date(2026, 11, 15)
  const p = savingsPlan({ savings_target: 15000, saved_so_far: 6200, timeline_months: 30 }, '2027-11-15', today)
  assert.equal(p.monthsLeft, 11)
  assert.equal(Math.round(p.perMonth), 800)
  assert.equal(Math.round(p.ratio * 100), 41)
  assert.equal(p.reached, false)
})
check('savings: no date falls back to timeline, done goals ask for nothing', () => {
  const p = savingsPlan({ savings_target: 1200, saved_so_far: 0, timeline_months: 12 }, null)
  assert.equal(p.perMonth, 100)
  const done = savingsPlan({ savings_target: 1000, saved_so_far: 1200 }, '2027-01-01')
  assert.equal(done.reached, true)
  assert.equal(done.perMonth, null)
  assert.equal(done.ratio, 1)
  assert.equal(savingsPlan({ savings_target: 0 }), null)
})
check('savings: a goal date this month asks for the whole remainder', () => {
  const p = savingsPlan({ savings_target: 500, saved_so_far: 200 }, '2026-12-20', new Date(2026, 11, 15))
  assert.equal(p.monthsLeft, 0)
  assert.equal(p.perMonth, 300)
  assert.equal(monthsUntil('2026-01-01', new Date(2026, 11, 15)), 0)
})
check('savings: name falls back to Emergency fund', () => {
  assert.equal(savingsName({ name: '  Japan trip ' }), 'Japan trip')
  assert.equal(savingsName({}), 'Emergency fund')
  assert.equal(savingsName(null), 'Emergency fund')
})
check('streak: a run that ended yesterday is still alive', () => {
  const today = new Date(2026, 11, 15, 9)
  const s = runningStreak(['2026-12-14', '2026-12-13', '2026-12-12', '2026-12-10'], today)
  assert.equal(s.days, 3)
  assert.equal(s.loggedToday, false)
  assert.equal(s.since.getDate(), 12)
  const t = runningStreak(['2026-12-15', '2026-12-14', new Date(2026, 11, 13, 22, 30)], today)
  assert.equal(t.days, 3)
  assert.equal(t.loggedToday, true)
  assert.equal(runningStreak(['2026-12-12'], today).days, 0)
})
check('streak: "since" reads like a person', () => {
  const today = new Date(2026, 11, 15)
  assert.equal(sinceWords(new Date(2026, 10, 3), today), 'since early November')
  assert.equal(sinceWords(new Date(2025, 11, 25), today), 'since late December 2025')
  assert.match(sinceWords(new Date(2026, 11, 12), today), /^since [A-Z][a-z]+day$/)
  assert.equal(sinceWords(new Date(2026, 11, 1), today), 'since Dec 1')
})
check('vision: week number and countdowns', () => {
  assert.deepEqual(isoWeek(new Date(2026, 11, 14)), { year: 2026, week: 51 })
  assert.deepEqual(isoWeek(new Date(2027, 0, 1)), { year: 2026, week: 53 })
  const today = new Date(2026, 11, 15)
  assert.equal(countdown('2026-12-15', today), 'today')
  assert.equal(countdown('2026-12-18', today), '3 days away')
  assert.equal(countdown('2027-02-15', today), 'about 9 weeks away')
  assert.equal(countdown('2026-12-01', today), 'about 2 weeks ago')
})
check('weight pace words: one sentence for every screen', () => {
  const today = new Date(2026, 11, 15)
  assert.equal(paceNote({ reached: true }, 178, null, today).text, "you've reached 178, nice work")
  assert.equal(paceNote({ status: 'green', projectedDate: '2027-02-10' }, 178, null, today).text, 'on this pace: 178 by about Feb 10')
  assert.equal(paceNote(null, 178), null)
})

for (const [status, name] of cases) console.log(`${status === 'ok' ? '  ok' : 'FAIL'}  ${name}`)
const failed = cases.filter(([s]) => s !== 'ok')
console.log(`\n${cases.length - failed.length}/${cases.length} passed`)
process.exit(failed.length ? 1 : 0)
