// "Any bank (CSV file)": import transactions downloaded from a bank's website.
// Contract: default export BankCsvSheet({ open, onClose, accounts, onImported })
//   accounts    rows from money_accounts (to pick which account the file is for).
//               With none, a small "New account" form makes one on import.
//   onImported  called with { inserted, accountId } after rows are saved
//
// The balance step sets the account's starting balance to what the bank shows
// today, from now on. Everything in the file is in the past, so it counts as
// history and Vita's balance matches the bank's.
import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { BottomSheet, Button } from '../ui'
import { supabase } from '../../lib/supabase'
import { isPayDeposit } from '../../lib/connectors'
import { readBankFile, rowDay, summarise } from '../../lib/bankCsv'
import { formatCurrency, formatDate } from '../../lib/helpers'
import { useConnections } from '../../hooks/useConnections'

const CHUNK = 500
const PREVIEW = 8
const KINDS = [
  { kind: 'chequing', label: 'Chequing' },
  { kind: 'credit_card', label: 'Credit card' },
]
const inputClass = 'w-full bg-card-2 rounded-[12px] px-3.5 text-fg min-h-[44px]'

// '2026-12-07' → 'Dec 7' (with the year when it isn't this year).
function shortDay(day) {
  const [y, m, d] = day.split('-').map(Number)
  const opts = { month: 'short', day: 'numeric', ...(y !== new Date().getFullYear() && { year: 'numeric' }) }
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts)
}

// Typed text → a number with cents, '' → null, junk → NaN.
function readMoney(text) {
  const s = String(text).replace(/[$,\s]/g, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}

export default function BankCsvSheet({ open, onClose, accounts = [], onImported }) {
  const { byProvider, markSynced } = useConnections()
  const [fileName, setFileName] = useState('')
  const [text, setText] = useState('')
  const [flip, setFlip] = useState(false)
  const [accountId, setAccountId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [newKind, setNewKind] = useState('chequing')
  const [newName, setNewName] = useState(null) // null = use the kind's name
  const [balanceText, setBalanceText] = useState('')
  const [balanceEdited, setBalanceEdited] = useState(false)
  const inputRef = useRef(null)
  const createdId = useRef(null) // a new account made by an import that then failed

  // Start fresh each time. With one account, it's the one; with more, ask.
  const accountKey = accounts.map(a => a.id).join(',')
  useEffect(() => {
    if (!open) {
      setFileName(''); setText(''); setFlip(false); setSaving(false)
      setNewKind('chequing'); setNewName(null); setBalanceText(''); setBalanceEdited(false)
      createdId.current = null
    }
    setAccountId(accountKey && !accountKey.includes(',') ? accountKey : null)
  }, [open, accountKey])

  const payKeywords = byProvider('deposit_pay')?.settings
  const result = useMemo(() => (text ? readBankFile(text, { flip }) : null), [text, flip])
  const rows = useMemo(
    () => (result?.rows || []).map(r => ({ ...r, category: isPayDeposit(r, payKeywords) ? 'pay' : null })),
    [result, payKeywords],
  )
  const sum = useMemo(() => summarise(rows), [rows])
  const payCount = rows.filter(r => r.category === 'pay').length
  const needsAccount = accounts.length > 1 && !accountId

  // No account yet: one is made on import.
  const creating = accounts.length === 0
  const kindLabel = KINDS.find(k => k.kind === newKind).label
  const name = newName ?? kindLabel
  const account = creating ? null : accounts.find(a => a.id === accountId) || null
  const kind = creating ? newKind : account?.kind
  const isCard = kind === 'credit_card'
  const lastBalance = result?.lastBalance || null

  // Prefill the balance from the file until the person types their own.
  // Cards often show what's owed as a negative: owing is stored positive.
  useEffect(() => {
    if (balanceEdited) return
    if (!lastBalance) { setBalanceText(''); return }
    const v = isCard ? Math.abs(lastBalance.amount) : lastBalance.amount
    setBalanceText(v.toFixed(2))
  }, [lastBalance, isCard, balanceEdited])

  const showBalance = rows.length > 0 && (creating || !!account)
  const typed = readMoney(balanceText)
  // A card's owing is stored positive, whichever way the person typed it.
  const balance = isCard && typeof typed === 'number' && !Number.isNaN(typed) ? Math.abs(typed) : typed
  const balanceBad = Number.isNaN(balance) || (creating && balance === null)

  const pick = async e => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      setText(await f.text())
      setFileName(f.name)
      setFlip(false)
      setBalanceEdited(false)
    } catch (err) {
      toast.error(err?.message || 'Could not read that file')
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  const save = async () => {
    setSaving(true)
    try {
      // Rows dated today sit at noon; start the balance after the latest one
      // so nothing in the file is counted on top of today's balance.
      const latest = rows.reduce((m, r) => Math.max(m, new Date(r.occurred_at).getTime() + 1000), 0)
      const starting_at = new Date(Math.max(Date.now(), latest)).toISOString()
      const setBalance = balance !== null && !Number.isNaN(balance)

      let account_id = accountId || null
      if (creating) {
        account_id = createdId.current
        if (!account_id) {
          const { data, error } = await supabase
            .from('money_accounts')
            .insert({ name: name.trim() || kindLabel, kind: newKind, starting_balance: balance, starting_at })
            .select('id')
            .single()
          if (error) throw error
          account_id = createdId.current = data.id
        }
      }

      let inserted = 0
      for (let i = 0; i < rows.length; i += CHUNK) {
        // `balance` is only for this sheet: money_transactions has no such column.
        const chunk = rows.slice(i, i + CHUNK).map(({ balance: _, ...r }) => ({ ...r, account_id }))
        const { data, error } = await supabase
          .from('money_transactions')
          .upsert(chunk, { onConflict: 'user_id,source_ref', ignoreDuplicates: true })
          .select('id')
        if (error) throw error
        inserted += data?.length || 0
      }
      // A new account already has its balance. An existing one gets it now.
      if (setBalance && account_id && !creating) {
        const { error } = await supabase
          .from('money_accounts')
          .update({ starting_balance: balance, starting_at })
          .eq('id', account_id)
        if (error) throw error
      }

      await markSynced('bank_csv')
      const already = rows.length - inserted
      const parts = [`Imported ${inserted}${already ? ` (${already} already there)` : ''}`]
      if (setBalance) parts.push(`${isCard ? 'owing' : 'balance'} set to ${formatCurrency(balance)}`)
      toast.success(parts.join(' · '))
      onImported?.({ inserted, accountId: account_id })
      onClose()
    } catch (err) {
      toast.error(err?.message || 'Could not import')
    }
    setSaving(false)
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Import a bank file">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          On your bank's website, open the account, choose Download or Export, and pick CSV. Then choose the file here.
        </p>

        <label className="block">
          <span className="sr-only">Choose a CSV file</span>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={pick}
            className="block w-full text-sm text-transparent file:mr-3 file:h-9 file:px-3 file:rounded-[10px] file:border-0 file:bg-card-2 file:text-fg file:text-[13px] file:font-semibold"
          />
        </label>
        {fileName && <p className="-mt-2 text-xs text-muted truncate">{fileName}</p>}

        {accounts.length > 1 && (
          <div>
            <p className="text-[13px] font-semibold text-fg-2">Which account is this file for?</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {accounts.map(a => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={accountId === a.id}
                  onClick={() => setAccountId(a.id)}
                  className={`h-9 px-3 rounded-full text-[13px] font-semibold ${accountId === a.id ? 'bg-accent-soft text-accent' : 'bg-card-2 text-fg-2'}`}
                >
                  {a.name || 'Account'}
                </button>
              ))}
            </div>
          </div>
        )}
        {accounts.length === 1 && <p className="text-sm text-fg-2">For {accounts[0].name || 'your account'}.</p>}
        {creating && (
          <div>
            <p className="text-[13px] font-semibold text-fg-2">New account</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {KINDS.map(k => (
                <button
                  key={k.kind}
                  type="button"
                  aria-pressed={newKind === k.kind}
                  onClick={() => setNewKind(k.kind)}
                  className={`h-9 px-3 rounded-full text-[13px] font-semibold ${newKind === k.kind ? 'bg-accent-soft text-accent' : 'bg-card-2 text-fg-2'}`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <label className="block mt-2">
              <span className="sr-only">Account name</span>
              <input className={inputClass} value={name} onChange={e => setNewName(e.target.value)} placeholder={kindLabel} maxLength={60} />
            </label>
          </div>
        )}

        {result && rows.length === 0 && (
          <p className="text-sm text-muted">
            Vita couldn't find any transactions in {fileName || 'this file'}. Check it's the CSV download, not a PDF statement.
          </p>
        )}

        {rows.length > 0 && (
          <div className="bg-card-2 rounded-[12px] px-3.5 py-3">
            <p className="text-sm font-semibold text-fg">
              {sum.count} transaction{sum.count === 1 ? '' : 's'}
              <span className="font-normal text-muted"> · {formatDate(sum.from)}{sum.to !== sum.from ? ` to ${formatDate(sum.to)}` : ''}</span>
            </p>
            <p className="mt-1 text-sm text-fg-2 tabular-nums">
              In <span className="text-[#34D399] font-semibold">{formatCurrency(sum.inTotal)}</span>
              {' · '}Out <span className="text-fg font-semibold">{formatCurrency(sum.outTotal)}</span>
            </p>
            {payCount > 0 && <p className="mt-1 text-sm text-accent">{payCount} look{payCount === 1 ? 's' : ''} like pay</p>}

            <div className="mt-2">
              {rows.slice(0, PREVIEW).map(r => (
                <div key={r.source_ref} className="flex items-center gap-3 py-1.5 border-b border-divider last:border-b-0">
                  <span className="w-[86px] shrink-0 text-xs text-muted">{formatDate(rowDay(r))}</span>
                  <span className="flex-1 min-w-0 text-sm text-fg truncate">{r.merchant || 'Bank transaction'}</span>
                  <span className={`text-sm font-semibold tabular-nums ${r.direction === 'in' ? 'text-[#34D399]' : 'text-fg'}`}>
                    {r.direction === 'in' ? '+' : '-'}{formatCurrency(r.amount)}
                  </span>
                </div>
              ))}
              {rows.length > PREVIEW && <p className="pt-1.5 text-xs text-muted">and {rows.length - PREVIEW} more</p>}
            </div>

            {result.skipped > 0 && (
              <p className="mt-2 text-xs text-muted">{result.skipped} line{result.skipped === 1 ? '' : 's'} couldn't be read and will be left out.</p>
            )}
            {result.format && <p className="mt-1 text-xs text-muted">Read as {result.format}.</p>}
          </div>
        )}

        {showBalance && (
          <label className="block">
            <span className="text-[13px] font-semibold text-fg-2">
              {isCard ? 'Owing on this card today' : 'Balance on this account today'}
              {!creating && <span className="font-normal text-muted"> (optional)</span>}
            </span>
            <input
              className={`${inputClass} mt-1.5 text-lg font-bold tabular-nums`}
              type="text"
              inputMode="decimal"
              value={balanceText}
              onChange={e => { setBalanceText(e.target.value); setBalanceEdited(true) }}
              placeholder="0.00"
              aria-invalid={Number.isNaN(balance) || undefined}
            />
            <span className="block mt-1 text-xs text-muted">
              {Number.isNaN(balance)
                ? 'Type a number, like 1234.56.'
                : lastBalance
                  ? `From your file, as of ${shortDay(lastBalance.day)}. Change it if it has moved since.`
                  : `Check your bank app and type today's ${isCard ? 'amount owing' : 'balance'} so Vita's matches.`}
              {!creating && !Number.isNaN(balance) && ' Leave it empty to keep the balance as it is.'}
            </span>
          </label>
        )}

        {result && (result.rows.length > 0 || flip) && (
          <label className="flex items-center gap-3 text-sm text-fg-2">
            <input type="checkbox" checked={flip} onChange={e => setFlip(e.target.checked)} />
            Charges show as positive? Flip in/out
          </label>
        )}

        <Button full disabled={saving || rows.length === 0 || needsAccount || balanceBad} onClick={save}>
          {saving
            ? 'Importing…'
            : needsAccount && rows.length
              ? 'Pick an account first'
              : creating && rows.length && balance === null
                ? `Type today's ${isCard ? 'amount owing' : 'balance'} first`
                : rows.length ? `Import ${rows.length} transaction${rows.length === 1 ? '' : 's'}` : 'Import'}
        </Button>
      </div>
    </BottomSheet>
  )
}
