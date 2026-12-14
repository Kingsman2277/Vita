// "Any bank (CSV file)": import transactions downloaded from a bank's website.
// Contract: default export BankCsvSheet({ open, onClose, accounts, onImported })
//   accounts    rows from money_accounts (to pick which account the file is for)
//   onImported  called with { inserted } after rows are saved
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

export default function BankCsvSheet({ open, onClose, accounts = [], onImported }) {
  const { byProvider, markSynced } = useConnections()
  const [fileName, setFileName] = useState('')
  const [text, setText] = useState('')
  const [flip, setFlip] = useState(false)
  const [accountId, setAccountId] = useState(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef(null)

  // Start fresh each time. With one account, it's the one; with more, ask.
  const accountKey = accounts.map(a => a.id).join(',')
  useEffect(() => {
    if (!open) { setFileName(''); setText(''); setFlip(false); setSaving(false) }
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

  const pick = async e => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      setText(await f.text())
      setFileName(f.name)
      setFlip(false)
    } catch (err) {
      toast.error(err?.message || 'Could not read that file')
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  const save = async () => {
    setSaving(true)
    try {
      const account_id = accountId || null
      let inserted = 0
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK).map(r => ({ ...r, account_id }))
        const { data, error } = await supabase
          .from('money_transactions')
          .upsert(chunk, { onConflict: 'user_id,source_ref', ignoreDuplicates: true })
          .select('id')
        if (error) throw error
        inserted += data?.length || 0
      }
      await markSynced('bank_csv')
      toast.success(`Imported ${inserted} (${rows.length - inserted} already there)`)
      onImported?.({ inserted })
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
        {accounts.length === 0 && <p className="text-sm text-muted">Add an account in Money hub to track its balance.</p>}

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

        {result && (result.rows.length > 0 || flip) && (
          <label className="flex items-center gap-3 text-sm text-fg-2">
            <input type="checkbox" checked={flip} onChange={e => setFlip(e.target.checked)} />
            Charges show as positive? Flip in/out
          </label>
        )}

        <Button full disabled={saving || rows.length === 0 || needsAccount} onClick={save}>
          {saving ? 'Importing…' : needsAccount && rows.length ? 'Pick an account first' : rows.length ? `Import ${rows.length} transaction${rows.length === 1 ? '' : 's'}` : 'Import'}
        </Button>
      </div>
    </BottomSheet>
  )
}
