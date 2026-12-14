// Guided setup: which of the three first steps a person has done, worked out
// from their data (never from a stored "done" flag), plus a few small helpers
// for the setup screen. Pure: no React, safe to run under node.
import { isPayDeposit } from './connectors.js'

export const SETUP_STEPS = [
  { id: 'bank', title: 'Your bank', optional: false },
  { id: 'pay', title: 'Your pay', optional: false },
  { id: 'work', title: 'Work money', optional: true },
]

const list = x => (Array.isArray(x) ? x : [])

function payWords(connections) {
  const row = list(connections).find(c => c?.provider === 'deposit_pay')
  return list(row?.settings?.keywords).map(w => String(w).trim()).filter(Boolean)
}

// accounts, transactions, connections: rows (only their length / a few fields
// are read, so a `limit(1)` query is enough). skipped: { work?: boolean }.
export function setupSteps({ accounts, transactions, connections, skipped } = {}) {
  const conns = list(connections)
  const hasBankLink = conns.some(c => c?.category === 'bank')
  const done = {
    bank: list(accounts).length > 0 && (hasBankLink || list(transactions).length > 0),
    pay: payWords(conns).length > 0,
    work: conns.some(c => c?.category === 'work') || !!skipped?.work,
  }
  return SETUP_STEPS.map(s => ({
    ...s,
    done: done[s.id],
    skipped: s.id === 'work' && !!skipped?.work && !conns.some(c => c?.category === 'work'),
  }))
}

// { done, total, complete, next } — next is the first step still to do.
export function setupProgress(steps) {
  const all = list(steps)
  const isDone = s => !!s.done || (!!s.optional && !!s.skipped)
  const done = all.filter(isDone).length
  return { done, total: all.length, complete: all.length > 0 && done === all.length, next: all.find(s => !isDone(s)) || null }
}

// ---------------------------------------------------------------------------
// One-tap pay words: merchants on money coming in that show up 2+ times.

const NOT_PAY = /e-?\s?transfer|interac|refund|interest|reversal|rebate|cash\s?back|returned|transfer from|deposit from/i
const MAX_WORDS = 3

// The leading words of a merchant, stopping at the first one with a digit
// or a symbol (reference numbers). Stays a plain substring of the original,
// so the keyword match in isPayDeposit finds it.
function leadingPhrase(text) {
  const words = []
  for (const w of String(text || '').toLowerCase().trim().split(/\s+/)) {
    if (!w || /[0-9#*@$]/.test(w)) break
    words.push(w)
    if (words.length === MAX_WORDS) break
  }
  return words.join(' ').replace(/[^a-z]+$/, '').trim()
}

// Up to 4 suggestions, most frequent first.
export function suggestPayWords(transactions, { limit = 4 } = {}) {
  const counts = new Map()
  for (const tx of list(transactions)) {
    if (tx?.direction !== 'in') continue
    const text = `${tx.merchant || ''}`.trim() || `${tx.description || ''}`.trim()
    if (!text || NOT_PAY.test(text)) continue
    const phrase = leadingPhrase(text)
    if (phrase.length < 3) continue
    counts.set(phrase, (counts.get(phrase) || 0) + 1)
  }
  const deposits = list(transactions).filter(tx => tx?.direction === 'in')
  const hits = w => deposits.filter(tx => isPayDeposit(tx, { keywords: [w] })).length
  const out = []
  const ranked = [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  for (const [phrase] of ranked) {
    // Only offer words that really pick those deposits out. The match is a
    // plain "contains", so odd spacing in the bank's text can break a longer
    // phrase: drop words from the end until it matches again.
    const words = phrase.split(' ')
    let pick = null
    for (let n = words.length; n > 0 && !pick; n--) {
      const w = words.slice(0, n).join(' ')
      if (w.length >= 3 && hits(w) >= 2) pick = w
    }
    if (pick && !out.includes(pick)) out.push(pick)
    if (out.length === limit) break
  }
  return out
}

// ---------------------------------------------------------------------------
// Remembered choices, per person, in localStorage.

export const SETUP_FLAGS = ['workSkipped', 'dismissed']

export function setupKey(userId, flag) {
  return `vita:setup:${userId || 'anon'}:${flag}`
}

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}

export function readSetupFlags(userId) {
  const ls = store()
  const out = {}
  for (const f of SETUP_FLAGS) {
    let v = false
    try { v = ls?.getItem(setupKey(userId, f)) === '1' } catch { /* private mode */ }
    out[f] = v
  }
  return out
}

export function writeSetupFlag(userId, flag, on) {
  const ls = store()
  try {
    if (on) ls?.setItem(setupKey(userId, flag), '1')
    else ls?.removeItem(setupKey(userId, flag))
  } catch { /* private mode: it just won't be remembered */ }
}
