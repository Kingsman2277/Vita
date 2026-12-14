// Reads a transactions file downloaded from any bank's website (CSV) into
// rows for money_transactions. Pure functions: no React, no Supabase.
//
// Two kinds of file are handled:
//   - with a header row: columns are found by name (Date, Description,
//     Amount, or Debit + Credit, and so on). A few lines of account info above
//     the header are fine.
//   - without one (many Canadian banks): `date, description, debit, credit`
//     with maybe a card number or balance after, or `date, description, amount`.
//     The layout is worked out from the first rows.

// --- CSV --------------------------------------------------------------------

// CSV text → array of rows (arrays of strings). Handles quoted fields, "" as an
// escaped quote, commas and newlines inside quotes, CRLF and a leading BOM.
// Blank lines are dropped.
export function parseCsv(text) {
  const s = String(text ?? '').replace(/^﻿/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  let i = 0
  const endField = () => { row.push(field); field = '' }
  const endRow = () => {
    endField()
    if (row.some(c => c.trim() !== '')) rows.push(row)
    row = []
  }
  while (i < s.length) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue }
        quoted = false
        i++
        continue
      }
      field += ch
      i++
      continue
    }
    if (ch === '"') { quoted = true; i++; continue }
    if (ch === ',') { endField(); i++; continue }
    if (ch === '\r') { endRow(); i += s[i + 1] === '\n' ? 2 : 1; continue }
    if (ch === '\n') { endRow(); i++; continue }
    field += ch
    i++
  }
  if (field !== '' || row.length) endRow()
  return rows
}

// --- Dates ------------------------------------------------------------------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const monthOf = word => {
  const i = MONTHS.indexOf(String(word).slice(0, 3).toLowerCase())
  return i < 0 ? 0 : i + 1
}
const fullYear = y => (y < 100 ? 2000 + y : y)
const pad = n => String(n).padStart(2, '0')

function ymd(y, m, d) {
  y = fullYear(y)
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1)) return null
  if (d > new Date(y, m, 0).getDate()) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

// Anything after the date (a time, say) is allowed and ignored.
const RE_ISO = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[ T])/
const RE_SLASH = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:$|[ T])/
const RE_MON_D_Y = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:$|[ T,])/
const RE_D_MON_Y = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{2}|\d{4})(?:$|[ T,])/

// One cell → 'YYYY-MM-DD' (or null). `order` decides 04/05/2026: 'mdy' or 'dmy'.
export function parseDate(raw, order = 'mdy') {
  const s = String(raw ?? '').trim()
  if (!s) return null
  let m
  if ((m = s.match(RE_ISO))) return ymd(+m[1], +m[2], +m[3])
  if ((m = s.match(RE_SLASH))) {
    const [a, b] = [+m[1], +m[2]]
    return order === 'dmy' ? ymd(+m[3], b, a) : ymd(+m[3], a, b)
  }
  if ((m = s.match(RE_MON_D_Y)) && monthOf(m[1])) return ymd(+m[3], monthOf(m[1]), +m[2])
  if ((m = s.match(RE_D_MON_Y)) && monthOf(m[2])) return ymd(+m[3], monthOf(m[2]), +m[1])
  return null
}

const isDateLike = s => !!(parseDate(s, 'mdy') || parseDate(s, 'dmy'))

// Pick MM/DD or DD/MM for a whole file: the one that reads every date, and
// MM/DD when both do. If neither reads them all, the one that reads more.
function dateOrder(cells) {
  let mdy = 0
  let dmy = 0
  for (const c of cells) {
    if (parseDate(c, 'mdy')) mdy++
    if (parseDate(c, 'dmy')) dmy++
  }
  return dmy > mdy ? 'dmy' : 'mdy'
}

// --- Amounts ----------------------------------------------------------------

// '$1,234.56' → 1234.56, '(12.34)' and '12.34-' → -12.34, '' → null,
// anything else that isn't a number → NaN.
export function parseAmount(raw) {
  let s = String(raw ?? '').trim()
  if (!s) return null
  s = s.replace(/[$\s,]/g, '').replace(/^(?:CAD|USD|C|US)(?=[-+(.\d])/i, '').replace(/([\d.)])(?:CAD|USD)$/i, '$1')
  if (!s || s === '-') return null
  let neg = false
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1) } else if (s.startsWith('+')) s = s.slice(1)
  if (/^\(.*\)$/.test(s)) { neg = !neg; s = s.slice(1, -1) }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1) }
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(s)) return NaN
  const n = Number(s)
  return neg ? -n : n
}

const cents = n => Math.round(Math.abs(n) * 100)
const isNumOrEmpty = s => { const n = parseAmount(s); return n === null || Number.isFinite(n) }
const isFilled = s => { const n = parseAmount(s); return Number.isFinite(n) && n !== 0 }

// --- Descriptions -----------------------------------------------------------

// Tidy a description for display: one space between words, card and account
// numbers (7+ digits in a row) hidden, at most 120 characters.
export function cleanMerchant(raw) {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().replace(/\d{7,}/g, '••••').slice(0, 120)
}

const refText = merchant => merchant.toLowerCase().replace(/[^a-z0-9•]+/g, ' ').trim().slice(0, 80)

// --- Headers ----------------------------------------------------------------

const key = h => String(h ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
// Drop words like "amount" and currency codes so "Withdrawal Amount (CAD)" → "withdrawal".
const core = h => key(h).split(' ').filter(w => !['amount', 'amt', 'cad', 'usd'].includes(w)).join(' ')

const DATE_NAMES = ['transaction date', 'trans date', 'date', 'posted date', 'posting date', 'date posted', 'post date', 'posted', 'value date']
const DESC_NAMES = ['description', 'description 1', 'transaction description', 'payee', 'merchant', 'merchant name', 'name', 'memo', 'narrative']
const AMOUNT_KEYS = ['amount', 'cad', 'usd', 'amount cad', 'amount usd', 'transaction amount']
const DEBIT_CORES = ['debit', 'debits', 'withdrawal', 'withdrawals', 'money out', 'paid out', 'out']
const CREDIT_CORES = ['credit', 'credits', 'deposit', 'deposits', 'money in', 'paid in', 'in']
const TYPE_KEYS = ['type', 'transaction type', 'debit credit', 'credit debit', 'dr cr', 'cr dr', 'transaction']

// First column whose name is in `names`, trying the names in order.
function findCol(keys, names) {
  for (const n of names) {
    const i = keys.indexOf(n)
    if (i >= 0) return i
  }
  return -1
}

function readHeader(cells) {
  if (cells.some(isDateLike)) return null
  const keys = cells.map(key)
  const cores = cells.map(core)
  const date = findCol(keys, DATE_NAMES)
  if (date < 0) return null
  const amounts = keys.map((k, i) => (AMOUNT_KEYS.includes(k) ? i : -1)).filter(i => i >= 0)
  const debit = cores.findIndex(c => DEBIT_CORES.includes(c))
  const credit = cores.findIndex(c => CREDIT_CORES.includes(c))
  const hasSplit = debit >= 0 && credit >= 0
  if (!hasSplit && !amounts.length) return null
  const desc = findCol(keys, DESC_NAMES)
  const desc2 = keys[desc] === 'description 1' ? keys.indexOf('description 2') : -1
  // Fallback description columns, used when the main one is blank on a row.
  const descAlt = DESC_NAMES.map(n => keys.indexOf(n)).filter(i => i >= 0 && i !== desc)
  return {
    header: true,
    date,
    desc: [desc, desc2].filter(i => i >= 0),
    descAlt,
    mode: hasSplit ? 'split' : 'signed',
    amounts,
    debit,
    credit,
    type: findCol(keys, TYPE_KEYS),
  }
}

// --- No header: infer the layout from the rows -------------------------------

function inferLayout(table) {
  const sample = table.filter(r => r.length >= 3 && r.some(isDateLike)).slice(0, 40)
  if (!sample.length) return null
  const width = Math.max(...sample.map(r => r.length))
  const col = i => sample.map(r => (r[i] ?? '').trim())
  const share = (i, test) => col(i).filter(test).length / sample.length

  let date = -1
  for (let i = 0; i < width; i++) if (share(i, isDateLike) >= 0.8) { date = i; break }
  if (date < 0) return null

  const isText = i => i !== date && share(i, s => s !== '' && !isNumOrEmpty(s) && !isDateLike(s)) >= 0.5
  const numeric = i => i !== date && share(i, isNumOrEmpty) >= 0.6
  let desc = -1
  for (let i = date + 1; i < width; i++) if (isText(i)) { desc = i; break }
  if (desc < 0) for (let i = 0; i < date; i++) if (isText(i)) { desc = i; break }

  const start = Math.max(date, desc) + 1
  const hasNegative = i => col(i).some(s => (parseAmount(s) ?? 0) < 0)
  const next = i => (i + 1 < width && numeric(i + 1) ? i + 1 : -1)
  let a = -1
  for (let i = start; i < width; i++) if (numeric(i)) { a = i; break }
  if (a < 0) return null
  let b = next(a)
  // A blank column before a signed amount (an unused cheque number, say).
  if (b >= 0 && !col(a).some(isFilled) && hasNegative(b)) { a = b; b = next(a) }

  const base = { header: false, date, desc: desc >= 0 ? [desc] : [], descAlt: [], type: -1 }
  if (b < 0) return { ...base, mode: 'signed', amounts: [a] }
  const both = sample.filter(r => isFilled(r[a]) && isFilled(r[b])).length
  // Two money columns both filled on most rows: amount then a running balance.
  if (both > sample.length / 2 || (hasNegative(a) && !col(b).some(isFilled))) return { ...base, mode: 'signed', amounts: [a] }
  return { ...base, mode: 'split', debit: a, credit: b }
}

// An unquoted "Dec 4, 2026" arrives as two cells, "Dec 4" and " 2026": join them.
function joinSplitDates(row) {
  const out = []
  for (let i = 0; i < row.length; i++) {
    if (/^\s*[A-Za-z]{3,9}\.?\s+\d{1,2}\s*$/.test(row[i]) && /^\s*\d{4}\s*$/.test(row[i + 1] ?? '')) {
      out.push(`${row[i].trim()}, ${row[i + 1].trim()}`)
      i++
    } else out.push(row[i])
  }
  return out
}

function formatLabel(layout, order) {
  const money = layout.mode === 'split' ? 'debit/credit' : 'amount'
  return `${layout.header ? 'header' : 'no header'}: date/description/${money}${order === 'dmy' ? ' (day first)' : ''}`
}

// --- The file ---------------------------------------------------------------

// Read a bank CSV file. Returns { rows, skipped, format }.
//   rows     ready for money_transactions (add account_id, category)
//   skipped  lines that looked like data but couldn't be read
//   format   short description of the layout found, or null
// `flip` swaps in and out, for card exports that show charges as positive.
export function readBankFile(text, { flip = false } = {}) {
  const table = parseCsv(text).map(joinSplitDates)
  let layout = null
  let first = 0
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    layout = readHeader(table[i])
    if (layout) { first = i + 1; break }
  }
  if (!layout) layout = inferLayout(table)
  if (!layout) return { rows: [], skipped: table.length, format: null }

  const data = table.slice(first)
  const cell = (r, i) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const order = dateOrder(data.map(r => cell(r, layout.date)).filter(isDateLike))

  // An unsigned amount column with a Debit/Credit type column next to it.
  const useType = layout.mode === 'signed' && layout.type >= 0 &&
    !data.some(r => layout.amounts.some(i => (parseAmount(cell(r, i)) ?? 0) < 0))

  const rows = []
  const seen = new Map()
  let skipped = 0
  for (const r of data) {
    const day = parseDate(cell(r, layout.date), order)
    if (!day) { skipped++; continue }

    let signed
    if (layout.mode === 'split') {
      const d = parseAmount(cell(r, layout.debit))
      const c = parseAmount(cell(r, layout.credit))
      if (Number.isNaN(d) || Number.isNaN(c)) { skipped++; continue }
      signed = Math.abs(c ?? 0) - Math.abs(d ?? 0)
    } else {
      const vals = layout.amounts.map(i => parseAmount(cell(r, i)))
      if (vals.some(Number.isNaN)) { skipped++; continue }
      signed = vals.find(v => v !== null && v !== 0) ?? 0
      if (useType) {
        const t = cell(r, layout.type).toLowerCase()
        if (/debit|^dr$|withdraw|purchase|payment out/.test(t)) signed = -Math.abs(signed)
        else if (/credit|^cr$|deposit/.test(t)) signed = Math.abs(signed)
      }
    }
    const amountCents = cents(signed)
    if (!amountCents) continue

    let direction = signed < 0 ? 'out' : 'in'
    if (flip) direction = direction === 'in' ? 'out' : 'in'

    let desc = layout.desc.map(i => cell(r, i)).filter(Boolean).join(' ')
    if (!desc) desc = layout.descAlt.map(i => cell(r, i)).find(Boolean) || ''
    const merchant = cleanMerchant(desc)

    const base = `${day}:${amountCents}:${direction}:${refText(merchant)}`
    const n = seen.get(base) || 0
    seen.set(base, n + 1)

    const [y, m, dd] = day.split('-').map(Number)
    rows.push({
      occurred_at: new Date(y, m - 1, dd, 12).toISOString(),
      amount: amountCents / 100,
      direction,
      merchant,
      source: 'csv_import',
      source_ref: `csv:${base}:${n}`,
    })
  }
  return { rows, skipped, format: formatLabel(layout, order) }
}

// The local calendar day of a row, 'YYYY-MM-DD'.
export function rowDay(row) {
  const d = new Date(row.occurred_at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Totals for the preview. Sums in cents so they don't drift.
export function summarise(rows) {
  let inC = 0
  let outC = 0
  let from = null
  let to = null
  for (const r of rows || []) {
    const c = Math.round(Number(r.amount) * 100)
    if (r.direction === 'in') inC += c
    else outC += c
    const day = rowDay(r)
    if (!from || day < from) from = day
    if (!to || day > to) to = day
  }
  return { count: (rows || []).length, from, to, inTotal: inC / 100, outTotal: outC / 100 }
}
