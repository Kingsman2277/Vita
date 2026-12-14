// Quick assertions for the shared formatters. No test runner in this project
// yet — run with `npm run check:helpers`.
import assert from 'node:assert/strict'
import { formatCurrency, formatDate } from '../src/lib/helpers.js'
import { emailSenders, isPayDeposit, workNotesName } from '../src/lib/connectors.js'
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

check('connectors: pay keywords, senders, work notes name', () => {
  const s = { keywords: ['Payroll', 'Acme Ltd'] }
  assert.equal(isPayDeposit({ direction: 'in', merchant: 'PAYROLL DEP' }, s), true)
  assert.equal(isPayDeposit({ direction: 'in', merchant: 'acme ltd' }, s), true)
  assert.equal(isPayDeposit({ direction: 'out', merchant: 'Payroll' }, s), false)
  assert.equal(isPayDeposit({ direction: 'in', merchant: 'E-Transfer' }, s), false)
  assert.equal(isPayDeposit({ direction: 'in', merchant: 'Payroll' }, { keywords: [] }), false)
  assert.deepEqual(emailSenders([{ provider: 'cibc', category: 'bank' }, { provider: 'bank_csv', category: 'bank' }]), ['cibc.com', 'cibc.ca', 'interac.ca'])
  assert.deepEqual(emailSenders([{ provider: 'td', category: 'bank' }]), [])
  assert.equal(workNotesName([{ provider: 'wheniwork', category: 'work' }]), 'When I Work')
  assert.equal(workNotesName([{ provider: 'work_notes', category: 'work' }]), 'your work notes')
  assert.equal(workNotesName([]), 'your work notes')
})

for (const [status, name] of cases) console.log(`${status === 'ok' ? '  ok' : 'FAIL'}  ${name}`)
const failed = cases.filter(([s]) => s !== 'ok')
console.log(`\n${cases.length - failed.length}/${cases.length} passed`)
process.exit(failed.length ? 1 : 0)
