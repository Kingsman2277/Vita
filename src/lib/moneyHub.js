// Pure maths for the Money Hub. Everything is done in integer cents, the same
// way financeReconciliation.js does it, so a running balance never drifts.

const toCents = n => Math.round(Number(n || 0) * 100)
const fromCents = c => c / 100

export function accountOf(accounts, kind) {
  return accounts.find(a => a.kind === kind) || null
}

// Transactions that count toward an account: assigned to it, and on or after
// the moment the starting balance was taken.
function txFor(account, transactions) {
  if (!account) return []
  const start = new Date(account.starting_at).getTime()
  return transactions.filter(
    t => t.account_id === account.id && new Date(t.occurred_at).getTime() >= start && !t.needs_review,
  )
}

// Chequing / savings: start + in − out.
export function runningBalance(account, transactions) {
  if (!account) return null
  let c = toCents(account.starting_balance)
  for (const t of txFor(account, transactions)) c += t.direction === 'in' ? toCents(t.amount) : -toCents(t.amount)
  return fromCents(c)
}

// Credit card: owing goes up with purchases, down with payments/refunds.
export function cardOwing(account, transactions) {
  if (!account) return null
  let c = toCents(account.starting_balance)
  for (const t of txFor(account, transactions)) c += t.direction === 'out' ? toCents(t.amount) : -toCents(t.amount)
  return fromCents(c)
}

export function monthFlows(transactions, now = new Date()) {
  const y = now.getFullYear()
  const m = now.getMonth()
  let inC = 0
  let outC = 0
  for (const t of transactions) {
    if (t.needs_review) continue
    const d = new Date(t.occurred_at)
    if (d.getFullYear() !== y || d.getMonth() !== m) continue
    if (t.direction === 'in') inC += toCents(t.amount)
    else outC += toCents(t.amount)
  }
  return { in: fromCents(inC), out: fromCents(outC) }
}

// Bills from recurring_expenses still to come this month (day_of_month after today).
export function billsLeft(recurring, now = new Date()) {
  const today = now.getDate()
  const left = recurring.filter(r => Number(r.day_of_month || 0) > today)
  return { items: left, total: fromCents(left.reduce((s, r) => s + toCents(r.amount), 0)) }
}

export function nextBill(recurring, now = new Date(), withinDays = 3) {
  const today = now.getDate()
  const soon = recurring
    .filter(r => {
      const d = Number(r.day_of_month || 0)
      return d > today && d - today <= withinDays
    })
    .sort((a, b) => a.day_of_month - b.day_of_month)
  return soon[0] || null
}

export function safeToSpend(balance, bills, owing) {
  if (balance == null) return null
  return fromCents(toCents(balance) - toCents(bills) - toCents(owing || 0))
}

export function owedTotals(owed) {
  const open = owed.filter(o => o.status === 'open')
  // The headline total is in CAD; other currencies are listed on their row.
  const cad = open.filter(o => !o.currency || o.currency === 'CAD')
  const total = fromCents(cad.reduce((s, o) => s + toCents(o.amount), 0))
  const otherCurrency = open.length - cad.length
  const byBusiness = {}
  for (const o of cad) {
    const k = o.business || 'Other'
    byBusiness[k] = fromCents(toCents(byBusiness[k] || 0) + toCents(o.amount))
  }
  return { open, total, byBusiness, otherCurrency }
}

// Plain, short flags. Each one says what happened and what to look at.
export function buildFlags({ transactions, owed, recurring, now = new Date() }) {
  const flags = []
  const review = transactions.filter(t => t.needs_review)
  if (review.length) {
    flags.push({ tone: 'attention', key: 'review', text: `${review.length} bank alert${review.length > 1 ? 's' : ''} I couldn't read. Tap to sort.` })
  }
  const guesses = transactions.filter(t => t.auto_sorted === 'guess' && !t.needs_review)
  if (guesses.length) {
    flags.push({ tone: 'neutral', key: 'guesses', text: `${guesses.length} sorted by best guess. Tap one to check it; Vita learns from it.` })
  }
  const dayAgo = now.getTime() - 24 * 3600 * 1000
  const big = transactions.filter(
    t => t.direction === 'out' && !t.needs_review && Number(t.amount) >= 200 && new Date(t.occurred_at).getTime() >= dayAgo,
  )
  for (const t of big.slice(0, 2)) {
    flags.push({ tone: 'attention', key: `big-${t.id}`, text: `Big spend: $${Number(t.amount).toFixed(2)}${t.merchant ? ` at ${t.merchant}` : ''} today.` })
  }
  const monthAgo = now.getTime() - 30 * 24 * 3600 * 1000
  const stale = owed.filter(o => o.status === 'open' && new Date(o.opened_on).getTime() < monthAgo)
  if (stale.length) {
    flags.push({ tone: 'attention', key: 'stale', text: `${stale.length} payment${stale.length > 1 ? 's' : ''} owed to you for over 30 days. Time for a nudge.` })
  }
  const bill = nextBill(recurring, now)
  if (bill) {
    const days = bill.day_of_month - now.getDate()
    flags.push({ tone: 'neutral', key: `bill-${bill.id}`, text: `${bill.name} ($${Number(bill.amount).toFixed(2)}) comes out in ${days} day${days > 1 ? 's' : ''}.` })
  }
  return flags
}

// ---------------------------------------------------------------------------
// Categories. Spending uses the Budget tab's categories plus the bill ones
// from recurring expenses; money moving between your own accounts and money
// coming in have their own. The database sorts each new row (money_rules) and
// learns from every edit saved here.

export const MONEY_CATEGORIES_OUT = [
  { value: 'groceries', label: 'Groceries' },
  { value: 'eating_out', label: 'Eating Out' },
  { value: 'transport', label: 'Transport & Parking' },
  { value: 'shopping', label: 'Shopping & Ent' },
  { value: 'subscription', label: 'Subscriptions' },
  { value: 'car', label: 'Car' },
  { value: 'housing', label: 'Housing' },
  { value: 'family', label: 'Family' },
  { value: 'pet', label: 'Pet' },
  { value: 'savings', label: 'Savings' },
  { value: 'card_payment', label: 'Card payment' },
  { value: 'other', label: 'Other' },
]

export const MONEY_CATEGORIES_IN = [
  { value: 'pay', label: 'Pay' },
  { value: 'transfer_in', label: 'Transfer in' },
  { value: 'refund', label: 'Refund' },
  { value: 'other', label: 'Other' },
]

export function categoryLabel(value) {
  if (!value) return null
  return [...MONEY_CATEGORIES_OUT, ...MONEY_CATEGORIES_IN].find(c => c.value === value)?.label || value
}

// Business names already in use, for the business field's suggestions.
export function knownBusinesses(transactions, owed) {
  const names = new Set()
  for (const r of [...transactions, ...owed]) if (r.business) names.add(r.business)
  return [...names].sort()
}

// ---------------------------------------------------------------------------
// Connection token + the Gmail script the user pastes into script.google.com.

export function newToken() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export function gmailScript({ url, token }) {
  return `// Vita · bank alerts sync. Runs in your own Google account.
// Sends new CIBC / Interac alert emails to your Vita money hub every 5 minutes.
const VITA_URL = '${url}';
const VITA_TOKEN = '${token}';

function syncToVita() {
  const props = PropertiesService.getUserProperties();
  const last = Number(props.getProperty('lastSync') || 0);
  const since = last ? last - 15 * 60 * 1000 : Date.now() - 2 * 24 * 3600 * 1000;
  const threads = GmailApp.search('from:(cibc.com OR cibc.ca OR interac.ca) newer_than:2d', 0, 50);
  const messages = [];
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (m.getDate().getTime() < since) return;
      messages.push({
        id: m.getId(),
        from: m.getFrom(),
        subject: m.getSubject(),
        date: m.getDate().toISOString(),
        body: m.getPlainBody().slice(0, 8000),
      });
    });
  });
  const startedAt = Date.now();
  if (messages.length) {
    const res = UrlFetchApp.fetch(VITA_URL, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ token: VITA_TOKEN, messages: messages }),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) {
      console.log('Vita sync failed: ' + res.getResponseCode() + ' ' + res.getContentText());
      return;
    }
    console.log('Vita sync: ' + res.getContentText());
  }
  props.setProperty('lastSync', String(startedAt));
}

// Run this once. It sets up the 5-minute timer and does a first sync.
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncToVita').timeBased().everyMinutes(5).create();
  syncToVita();
}
`
}
