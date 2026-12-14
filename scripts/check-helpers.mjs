// Quick assertions for the shared formatters. No test runner in this project
// yet — run with `npm run check:helpers`.
import assert from 'node:assert/strict'
import { formatCurrency, formatDate } from '../src/lib/helpers.js'
import { emailSenders, isPayDeposit, workNotesName } from '../src/lib/connectors.js'
import { matchClaims, merchantKey, parseClaims, stripWorkTag, workStatus } from '../src/lib/workSort.js'
import { parseCsv, readBankFile, rowDay, summarise } from '../src/lib/bankCsv.js'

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

// --- Any bank (CSV file) -----------------------------------------------------
const noon = (y, m, d) => new Date(y, m - 1, d, 12).toISOString()
const brief = r => [rowDay(r), r.amount, r.direction, r.merchant]

check('bank csv: parseCsv quotes, commas, newlines, CRLF, BOM, blank lines', () => {
  const got = parseCsv('﻿a,"b, c","say ""hi"""\r\n\r\n"two\nlines",,x\n')
  assert.deepEqual(got, [['a', 'b, c', 'say "hi"'], ['two\nlines', '', 'x']])
})
check('bank csv: no header, debit/credit with a masked card column', () => {
  const file = [
    '2026-12-01,ACORN BAKERY #12,4.50,,4500********1234',
    '2026-12-02,PAYMENT - THANK YOU,,250.00,4500********1234',
    '2026-12-03,BLUE OTTER TAXI,18.25,,4500********1234',
  ].join('\n')
  const { rows, skipped, format } = readBankFile(file)
  assert.equal(format, 'no header: date/description/debit/credit')
  assert.equal(skipped, 0)
  assert.deepEqual(rows.map(r => [r.amount, r.direction, r.merchant]), [
    [4.5, 'out', 'ACORN BAKERY #12'], [250, 'in', 'PAYMENT - THANK YOU'], [18.25, 'out', 'BLUE OTTER TAXI'],
  ])
  assert.equal(rows[0].occurred_at, noon(2026, 12, 1))
  assert.equal(rows[0].source, 'csv_import')
  assert.deepEqual(summarise(rows), { count: 3, from: '2026-12-01', to: '2026-12-03', inTotal: 250, outTotal: 22.75 })
})
check('bank csv: header with a signed amount and (12.34) negatives', () => {
  const file = 'Date,Description,Amount\n2026-11-28,Moss Hardware,(12.34)\n2026-11-29,Payroll Gizmo Inc,"1,500.00"\n2026-11-30,Zero fee,0.00\n'
  const { rows, skipped, format } = readBankFile(file)
  assert.equal(format, 'header: date/description/amount')
  assert.equal(skipped, 0)
  assert.deepEqual(rows.map(r => [r.amount, r.direction]), [[12.34, 'out'], [1500, 'in']])
})
check('bank csv: RBC-like Description 1 + 2 and CAD$', () => {
  const file = [
    '"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"',
    'Chequing,00000-1111111,12/1/2026,,"Contactless purchase","FERN GROCERS",-23.45,',
    'Chequing,00000-1111111,12/2/2026,,"Payroll Deposit","WIDGETCO",1200.00,',
  ].join('\n')
  const { rows, format } = readBankFile(file)
  assert.equal(format, 'header: date/description/amount')
  assert.deepEqual(rows.map(brief), [
    ['2026-12-01', 23.45, 'out', 'Contactless purchase FERN GROCERS'],
    ['2026-12-02', 1200, 'in', 'Payroll Deposit WIDGETCO'],
  ])
})
check('bank csv: DD/MM vs MM/DD from the whole file', () => {
  const dmy = readBankFile('Date,Description,Amount\n03/04/2026,Kiln Cafe,-4\n25/04/2026,Kiln Cafe,-4\n')
  assert.deepEqual(dmy.rows.map(r => rowDay(r)), ['2026-04-03', '2026-04-25'])
  assert.match(dmy.format, /day first/)
  const mdy = readBankFile('Date,Description,Amount\n03/04/2026,Kiln Cafe,-4\n04/25/2026,Kiln Cafe,-4\n')
  assert.deepEqual(mdy.rows.map(r => rowDay(r)), ['2026-03-04', '2026-04-25'])
  const both = readBankFile('Date,Description,Amount\n03/04/2026,Kiln Cafe,-4\n')
  assert.equal(rowDay(both.rows[0]), '2026-03-04')
  const words = readBankFile('"Dec 4, 2026",Kiln Cafe,-4.00,96.00\n4 Dec 2026,Kiln Cafe,-4.00,92.00\n')
  assert.equal(words.format, 'no header: date/description/amount')
  assert.deepEqual(words.rows.map(r => [rowDay(r), r.amount]), [['2026-12-04', 4], ['2026-12-04', 4]])
})
check('bank csv: quoted description with a comma', () => {
  const { rows } = readBankFile('2026-12-05,"Pebble & Co, Toronto ON",9.99,\n')
  assert.equal(rows[0].merchant, 'Pebble & Co, Toronto ON')
})
check('bank csv: identical rows get their own ref, re-reading gives the same refs', () => {
  const file = '2026-12-06,QUILL COFFEE,3.75,\n2026-12-06,QUILL COFFEE,3.75,\n2026-12-07,QUILL COFFEE,3.75,\n'
  const a = readBankFile(file).rows.map(r => r.source_ref)
  assert.equal(new Set(a).size, 3)
  assert.equal(a[0], 'csv:2026-12-06:375:out:quill coffee:0')
  assert.equal(a[1], 'csv:2026-12-06:375:out:quill coffee:1')
  assert.deepEqual(readBankFile(file).rows.map(r => r.source_ref), a)
})
check('bank csv: flip swaps in and out', () => {
  const file = 'Date,Description,Amount\n2026-12-08,Harbor Books,25.00\n2026-12-09,Payment received,-100.00\n'
  assert.deepEqual(readBankFile(file).rows.map(r => r.direction), ['in', 'out'])
  assert.deepEqual(readBankFile(file, { flip: true }).rows.map(r => r.direction), ['out', 'in'])
})
check('bank csv: long digit runs are hidden, spaces tidied', () => {
  const { rows } = readBankFile('2026-12-10,"  E-TRANSFER   1234567890123  Sam  ",,40.00\n')
  assert.equal(rows[0].merchant, 'E-TRANSFER •••• Sam')
  assert.equal(rows[0].merchant.length <= 120, true)
})
check('bank csv: junk lines are counted as skipped', () => {
  const file = [
    'Statement for account ending 9999',
    '2026-12-11,Cedar Deli,12.00,',
    'not a date,Cedar Deli,5.00,',
    '2026-12-12,Cedar Deli,abc,',
    '2026-12-13,Cedar Deli,,8.00',
  ].join('\n')
  const { rows, skipped } = readBankFile(file)
  assert.deepEqual(rows.map(r => [r.amount, r.direction]), [[12, 'out'], [8, 'in']])
  assert.equal(skipped, 3)
  assert.deepEqual(readBankFile('hello\nworld\n'), { rows: [], skipped: 2, format: null, lastBalance: null })
})
check('bank csv balance: header Balance column', () => {
  const file = [
    'Date,Description,Amount,Balance',
    '2026-12-01,Opening Llama Co,-10.00,"1,490.00"',
    '2026-12-03,Payroll Gizmo Inc,500.00,"1,990.00"',
    '2026-12-04,Fern Grocers,-40.00,"1,950.00"',
  ].join('\n')
  const { rows, lastBalance, format } = readBankFile(file)
  assert.equal(format, 'header: date/description/amount')
  assert.deepEqual(rows.map(r => r.balance), [1490, 1990, 1950])
  assert.deepEqual(lastBalance, { amount: 1950, day: '2026-12-04' })
  const running = readBankFile('Date,Payee,Debit,Credit,Running Balance\n2026-12-02,Kiln Cafe,4.00,,96.00\n')
  assert.deepEqual(running.lastBalance, { amount: 96, day: '2026-12-02' })
  const solde = readBankFile('Date,Description,Amount,Solde ($)\n2026-12-02,Kiln Cafe,-4.00,96.00\n')
  assert.deepEqual(solde.lastBalance, { amount: 96, day: '2026-12-02' })
})
check('bank csv balance: no header, debit/credit/balance', () => {
  const file = [
    '2026-12-01,ACORN BAKERY #12,4.50,,995.50',
    '2026-12-02,PAYROLL WIDGETCO,,250.00,"1,245.50"',
    '2026-12-03,BLUE OTTER TAXI,18.25,,"1,227.25"',
  ].join('\n')
  const { rows, lastBalance, format } = readBankFile(file)
  assert.equal(format, 'no header: date/description/debit/credit')
  assert.deepEqual(rows.map(r => [r.amount, r.direction, r.balance]), [[4.5, 'out', 995.5], [250, 'in', 1245.5], [18.25, 'out', 1227.25]])
  assert.deepEqual(lastBalance, { amount: 1227.25, day: '2026-12-03' })
  const signed = readBankFile('2026-12-01,Kiln Cafe,-4.00,96.00\n2026-12-02,Kiln Cafe,-4.00,92.00\n')
  assert.equal(signed.format, 'no header: date/description/amount')
  assert.deepEqual(signed.lastBalance, { amount: 92, day: '2026-12-02' })
})
check('bank csv balance: newest-first and oldest-first pick the right last row', () => {
  const oldest = [
    'Date,Description,Amount,Balance',
    '2026-12-05,Moss Hardware,-20.00,480.00',
    '2026-12-07,Kiln Cafe,-5.00,475.00',
    '2026-12-07,Harbor Books,-15.00,460.00',
  ].join('\n')
  assert.deepEqual(readBankFile(oldest).lastBalance, { amount: 460, day: '2026-12-07' })
  const newest = [
    'Date,Description,Amount,Balance',
    '2026-12-07,Harbor Books,-15.00,460.00',
    '2026-12-07,Kiln Cafe,-5.00,475.00',
    '2026-12-05,Moss Hardware,-20.00,480.00',
  ].join('\n')
  assert.deepEqual(readBankFile(newest).lastBalance, { amount: 460, day: '2026-12-07' })
  // All on one day: the order comes from how the balance moves.
  const sameDayNewest = 'Date,Description,Amount,Balance\n2026-12-07,Harbor Books,-15.00,460.00\n2026-12-07,Kiln Cafe,-5.00,475.00\n'
  assert.deepEqual(readBankFile(sameDayNewest).lastBalance, { amount: 460, day: '2026-12-07' })
  const sameDayOldest = 'Date,Description,Amount,Balance\n2026-12-07,Kiln Cafe,-5.00,475.00\n2026-12-07,Harbor Books,-15.00,460.00\n'
  assert.deepEqual(readBankFile(sameDayOldest).lastBalance, { amount: 460, day: '2026-12-07' })
})
check('bank csv balance: masked or long card number is not a balance', () => {
  const masked = readBankFile('2026-12-01,ACORN BAKERY,4.50,,4500********1234\n2026-12-02,PAYMENT,,250.00,4500********1234\n')
  assert.equal(masked.lastBalance, null)
  assert.equal('balance' in masked.rows[0], false)
  const digits = readBankFile('2026-12-01,ACORN BAKERY,4.50,,4500123412341234\n2026-12-02,PAYMENT,,250.00,4500123412341234\n')
  assert.equal(digits.lastBalance, null)
})
check('bank csv balance: no balance in the file → null', () => {
  const plain = readBankFile('Date,Description,Amount\n2026-12-02,Kiln Cafe,-4\n')
  assert.equal(plain.lastBalance, null)
  assert.equal('balance' in plain.rows[0], false)
  assert.equal(readBankFile('2026-12-05,"Pebble & Co, Toronto ON",9.99,\n').lastBalance, null)
})

for (const [status, name] of cases) console.log(`${status === 'ok' ? '  ok' : 'FAIL'}  ${name}`)
const failed = cases.filter(([s]) => s !== 'ok')
console.log(`\n${cases.length - failed.length}/${cases.length} passed`)
process.exit(failed.length ? 1 : 0)
