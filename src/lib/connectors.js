// The services a person can connect to Vita, grouped by what they feed.
// Each person's choices are rows in the `connections` table; this file is the
// catalogue. To add a provider, add an entry here (and a parser where its
// method needs one). Nothing else in the app should name a provider directly:
// read it from here instead.
//
// method:
//   email  alert emails forwarded by the person's own Gmail script
//          (supabase/functions/ingest-bank-alert picks a parser by sender)
//   csv    a file the person downloads from the provider and imports
//   paste  notes pasted in (or a CSV) — works for any app
//   rule   no outside account: Vita spots it in data it already has
// status: 'ready' can be connected today; 'soon' is listed so people can see
//   it is planned, and points them to a ready method meanwhile.

export const CATEGORIES = [
  { id: 'bank', title: 'Bank & cards', blurb: 'Purchases, deposits and balances.' },
  { id: 'pay', title: 'Pay', blurb: 'Paydays, so Vita knows when money lands.' },
  { id: 'work', title: 'Work & reimbursements', blurb: 'Shift notes and the spending your work pays back.' },
]

export const PROVIDERS = [
  // Bank & cards
  {
    id: 'cibc', category: 'bank', name: 'CIBC', method: 'email', status: 'ready', source: 'cibc_email',
    senders: ['cibc.com', 'cibc.ca', 'interac.ca'],
    blurb: 'Live. Purchase and deposit alert emails arrive within minutes.',
  },
  {
    id: 'bank_csv', category: 'bank', name: 'Any bank (CSV file)', method: 'csv', status: 'ready', source: 'csv_import',
    blurb: "Download your transactions from your bank's website and import the file.",
  },
  { id: 'td', category: 'bank', name: 'TD', method: 'email', status: 'soon', blurb: 'Alert emails coming. Use a CSV file for now.' },
  { id: 'rbc', category: 'bank', name: 'RBC', method: 'email', status: 'soon', blurb: 'Alert emails coming. Use a CSV file for now.' },
  { id: 'scotiabank', category: 'bank', name: 'Scotiabank', method: 'email', status: 'soon', blurb: 'Alert emails coming. Use a CSV file for now.' },
  { id: 'bmo', category: 'bank', name: 'BMO', method: 'email', status: 'soon', blurb: 'Alert emails coming. Use a CSV file for now.' },

  // Pay
  {
    id: 'deposit_pay', category: 'pay', name: 'Pay from bank deposits', method: 'rule', status: 'ready',
    defaults: { keywords: ['payroll'] },
    blurb: 'Spots paydays in your deposits by a word on them, like "Payroll" or your employer.',
  },

  // Work & reimbursements
  {
    id: 'wheniwork', category: 'work', name: 'When I Work', method: 'paste', status: 'ready', claimSource: 'wheniwork',
    blurb: 'Paste your shift notes or import an export. Vita matches each reimbursement to what you paid.',
  },
  {
    id: 'work_notes', category: 'work', name: 'Another app or a spreadsheet', method: 'paste', status: 'ready', claimSource: 'work_notes',
    blurb: 'Any list of dates and amounts: paste it or import a CSV.',
  },
  { id: 'deputy', category: 'work', name: 'Deputy', method: 'paste', status: 'soon', blurb: 'Direct sync coming. Paste notes for now.' },
  { id: 'homebase', category: 'work', name: 'Homebase', method: 'paste', status: 'soon', blurb: 'Direct sync coming. Paste notes for now.' },
  { id: 'sevenshifts', category: 'work', name: '7shifts', method: 'paste', status: 'soon', blurb: 'Direct sync coming. Paste notes for now.' },
]

export function providerById(id) {
  return PROVIDERS.find(p => p.id === id) || null
}

export function providersIn(category) {
  return PROVIDERS.filter(p => p.category === category)
}

// The person's connection for a category, preferring a ready provider.
// `connections` are rows from the connections table.
export function connectedIn(connections, category) {
  return (connections || []).filter(c => c.category === category && providerById(c.provider))
}

// Display name of whatever the person uses for work notes, for copy like
// "Add it to When I Work". Falls back to a neutral phrase.
export function workNotesName(connections) {
  const c = connectedIn(connections, 'work')[0]
  const p = c && providerById(c.provider)
  return p && p.id !== 'work_notes' ? p.name : 'your work notes'
}

// Every sender domain the person's email-alert banks use, for the Gmail script.
export function emailSenders(connections) {
  const out = new Set()
  for (const c of connectedIn(connections, 'bank')) {
    const p = providerById(c.provider)
    if (p?.method === 'email' && p.status === 'ready') for (const s of p.senders || []) out.add(s)
  }
  return [...out]
}

// Is this incoming transaction a payday? Case-insensitive word match on the
// merchant/description against the person's pay keywords.
export function isPayDeposit(tx, settings) {
  if (!tx || tx.direction !== 'in') return false
  const words = (settings?.keywords || []).map(w => String(w).trim().toLowerCase()).filter(Boolean)
  if (!words.length) return false
  const text = `${tx.merchant || ''} ${tx.description || ''} ${tx.subject || ''}`.toLowerCase()
  return words.some(w => text.includes(w))
}
