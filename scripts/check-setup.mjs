// Quick assertions for the guided setup helpers. Run with `npm run check:helpers`.
import assert from 'node:assert/strict'
import { readSetupFlags, setupKey, setupProgress, setupSteps, suggestPayWords, writeSetupFlag } from '../src/lib/setup.js'

const cases = []
const check = (name, fn) => {
  try { fn(); cases.push(['ok', name]) }
  catch (err) { cases.push(['FAIL', `${name} — ${err.message}`]) }
}

const acct = { id: 'a1', kind: 'chequing', name: 'Chequing' }
const tx = (merchant, direction = 'in', amount = 100) => ({ merchant, direction, amount })
const byId = steps => Object.fromEntries(steps.map(s => [s.id, s]))

// --- setupSteps -------------------------------------------------------------
check('steps: empty app has nothing done', () => {
  const steps = setupSteps({})
  assert.deepEqual(steps.map(s => s.id), ['bank', 'pay', 'work'])
  assert.deepEqual(steps.map(s => s.done), [false, false, false])
  assert.equal(byId(steps).work.optional, true)
  assert.equal(byId(steps).bank.optional, false)
})
check('steps: bank needs an account and a way in', () => {
  assert.equal(byId(setupSteps({ accounts: [acct] })).bank.done, false)
  assert.equal(byId(setupSteps({ transactions: [tx('Corner Bakery', 'out')] })).bank.done, false)
  assert.equal(byId(setupSteps({ accounts: [acct], transactions: [tx('Corner Bakery', 'out')] })).bank.done, true)
  assert.equal(byId(setupSteps({ accounts: [acct], connections: [{ provider: 'bank_csv', category: 'bank' }] })).bank.done, true)
})
check('steps: a bank link alone, with no account, is not enough', () => {
  assert.equal(byId(setupSteps({ connections: [{ provider: 'cibc', category: 'bank' }] })).bank.done, false)
})
check('steps: pay needs at least one word', () => {
  const pay = settings => byId(setupSteps({ connections: [{ provider: 'deposit_pay', category: 'pay', settings }] })).pay.done
  assert.equal(pay({ keywords: ['payroll'] }), true)
  assert.equal(pay({ keywords: [] }), false)
  assert.equal(pay({ keywords: ['  '] }), false)
  assert.equal(pay({}), false)
  assert.equal(pay(null), false)
})
check('steps: work is done by a connection or a skip', () => {
  assert.equal(byId(setupSteps({ connections: [{ provider: 'wheniwork', category: 'work' }] })).work.done, true)
  const skipped = byId(setupSteps({ skipped: { work: true } })).work
  assert.equal(skipped.done, true)
  assert.equal(skipped.skipped, true)
  assert.equal(byId(setupSteps({ skipped: { work: false } })).work.done, false)
})

// --- setupProgress ----------------------------------------------------------
check('progress: counts and next step', () => {
  const p = setupProgress(setupSteps({}))
  assert.deepEqual([p.done, p.total, p.complete, p.next.id], [0, 3, false, 'bank'])
  const q = setupProgress(setupSteps({ accounts: [acct], transactions: [tx('Corner Bakery', 'out')] }))
  assert.deepEqual([q.done, q.complete, q.next.id], [1, false, 'pay'])
})
check('progress: complete when the optional step is skipped', () => {
  const p = setupProgress(setupSteps({
    accounts: [acct],
    transactions: [tx('Corner Bakery', 'out')],
    connections: [{ provider: 'deposit_pay', category: 'pay', settings: { keywords: ['payroll'] } }],
    skipped: { work: true },
  }))
  assert.deepEqual([p.done, p.total, p.complete, p.next], [3, 3, true, null])
})
check('progress: an optional step marked skipped counts even if done is false', () => {
  const p = setupProgress([{ id: 'x', done: true }, { id: 'y', optional: true, skipped: true, done: false }])
  assert.equal(p.complete, true)
  assert.equal(setupProgress([]).complete, false)
  assert.equal(setupProgress(undefined).total, 0)
})

// --- suggestPayWords --------------------------------------------------------
check('pay words: repeated deposits, most frequent first', () => {
  const got = suggestPayWords([
    tx('PAYROLL DEP 48213 MAPLEWOOD FOODS'),
    tx('PAYROLL DEP 48977 MAPLEWOOD FOODS'),
    tx('Payroll Dep 49102 Maplewood Foods'),
    tx('BRIGHTSIDE STUDIO 0012'),
    tx('Brightside  Studio 0044'),
    tx('ONE-OFF GIFT SHOP'),
  ])
  // Double space in one of them: the phrase is shortened until it matches both.
  assert.deepEqual(got, ['payroll dep', 'brightside'])
  assert.deepEqual(suggestPayWords([tx('BRIGHTSIDE STUDIO 1'), tx('Brightside Studio 2')]), ['brightside studio'])
})
check('pay words: ignores money out, e-transfers, refunds and interest', () => {
  const got = suggestPayWords([
    tx('E-TRANSFER FROM SAM', 'in'), tx('E-TRANSFER FROM SAM', 'in'),
    tx('INTERAC e-Transfer', 'in'), tx('INTERAC e-Transfer', 'in'),
    tx('REFUND CEDAR DELI', 'in'), tx('REFUND CEDAR DELI', 'in'),
    tx('INTEREST', 'in'), tx('INTEREST', 'in'),
    tx('NORTHWIND GYM', 'out'), tx('NORTHWIND GYM', 'out'),
  ])
  assert.deepEqual(got, [])
})
check('pay words: every suggestion matches its deposits as a keyword', () => {
  const rows = [tx('ACME CORP PAY 0001'), tx('acme corp pay 0002')]
  const [w] = suggestPayWords(rows)
  assert.equal(w, 'acme corp pay')
  for (const r of rows) assert.equal(r.merchant.toLowerCase().includes(w), true)
})
check('pay words: at most four, falls back to description', () => {
  const rows = []
  for (const name of ['ALPHA CO', 'BRAVO CO', 'CHARLIE CO', 'DELTA CO', 'ECHO CO']) rows.push(tx(name), tx(name))
  rows.push(tx('ALPHA CO'))
  const got = suggestPayWords(rows)
  assert.equal(got.length, 4)
  assert.equal(got[0], 'alpha co')
  assert.deepEqual(suggestPayWords([{ direction: 'in', description: 'Lakeview Clinic' }, { direction: 'in', description: 'Lakeview Clinic' }]), ['lakeview clinic'])
})
check('pay words: junk in, empty out', () => {
  assert.deepEqual(suggestPayWords(undefined), [])
  assert.deepEqual(suggestPayWords([null, {}, tx(''), tx('12345'), tx('12345')]), [])
})

// --- remembered flags -------------------------------------------------------
check('flags: keys are per person', () => {
  assert.equal(setupKey('u1', 'dismissed'), 'vita:setup:u1:dismissed')
  assert.notEqual(setupKey('u1', 'dismissed'), setupKey('u2', 'dismissed'))
})
check('flags: round trip through a fake localStorage', () => {
  const mem = new Map()
  globalThis.localStorage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  }
  try {
    assert.deepEqual(readSetupFlags('u1'), { workSkipped: false, dismissed: false })
    writeSetupFlag('u1', 'workSkipped', true)
    assert.deepEqual(readSetupFlags('u1'), { workSkipped: true, dismissed: false })
    assert.deepEqual(readSetupFlags('u2'), { workSkipped: false, dismissed: false })
    writeSetupFlag('u1', 'workSkipped', false)
    assert.equal(readSetupFlags('u1').workSkipped, false)
  } finally { delete globalThis.localStorage }
  // No storage at all (node, private mode): reads false, writes do nothing.
  assert.deepEqual(readSetupFlags('u1'), { workSkipped: false, dismissed: false })
  writeSetupFlag('u1', 'dismissed', true)
})

for (const [status, name] of cases) console.log(`${status === 'ok' ? '  ok' : 'FAIL'}  ${name}`)
const failed = cases.filter(([s]) => s !== 'ok')
console.log(`\n${cases.length - failed.length}/${cases.length} passed`)
process.exit(failed.length ? 1 : 0)
