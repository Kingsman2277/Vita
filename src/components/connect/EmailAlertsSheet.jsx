import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { BottomSheet, Button } from '../ui'
import { gmailScript } from '../../lib/moneyHub'

const inputClass = 'w-full bg-card-2 rounded-[12px] px-3.5 text-fg min-h-[44px]'

// Makes the Gmail script that forwards a bank's alert emails to Vita.
//   provider     a PROVIDERS entry with method 'email'
//   senders      sender domains the script should pick up
//   createToken  async () => plain token (shown once, only its hash is stored)
//   children     optional extras under the steps, e.g. a Remove button
export default function EmailAlertsSheet({ open, onClose, provider, senders, createToken, children }) {
  const [script, setScript] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!open) setScript('') }, [open])
  const name = provider?.name || 'your bank'
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ingest-bank-alert`
  const make = async () => {
    setBusy(true)
    try {
      const token = await createToken()
      const list = senders?.length ? senders : provider?.senders || []
      setScript(gmailScript({ url, token, senders: list }))
    } catch (err) { toast.error(err?.message || 'Could not make the script') }
    setBusy(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(script); toast.success('Copied') } catch { toast.error('Select the text and copy it') }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={`Connect ${name} alerts`}>
      <ol className="text-sm text-fg-2 flex flex-col gap-2 list-decimal pl-5">
        <li>Make sure {name} sends its alerts to the Gmail you use here.</li>
        <li>Tap the button below and copy your script. It only works for your account; a new one replaces the old.</li>
        <li>Open script.google.com on a computer, choose New project, delete what's there and paste.</li>
        <li>Choose the <b>setup</b> function and press Run. Google asks you to allow Gmail access; allow it.</li>
      </ol>
      {!script ? (
        <Button className="mt-4" full disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make my script'}</Button>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          <textarea readOnly value={script} className={`${inputClass} font-mono text-[11px] h-48 py-2`} onFocus={e => e.target.select()} />
          <Button full onClick={copy}>Copy script</Button>
          <p className="text-xs text-muted">Keep this script private: it lets anything holding it add alerts to your hub. You'll only see it once.</p>
        </div>
      )}
      {children}
    </BottomSheet>
  )
}
