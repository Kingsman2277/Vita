import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AppHeader, BottomSheet, Button, Card, TagPill } from '../components/ui'
import SkeletonLoader from '../components/SkeletonLoader'
import EmailAlertsSheet from '../components/connect/EmailAlertsSheet'
import BankCsvSheet from '../components/connect/BankCsvSheet'
import { useConnections } from '../hooks/useConnections'
import { useMoneyHub } from '../hooks/useMoneyHub'
import { CATEGORIES, emailSenders, providersIn } from '../lib/connectors'

const inputClass = 'w-full bg-card-2 rounded-[12px] px-3.5 text-fg min-h-[44px]'

function timeAgo(ts) {
  if (!ts) return null
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

const Chevron = () => (
  <svg className="w-4 h-4 shrink-0 text-muted" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
  </svg>
)

function ProviderRow({ provider, connection, onClick }) {
  const synced = connection && timeAgo(connection.last_sync_at)
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 py-3 text-left border-b border-divider last:border-b-0"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-fg">{provider.name}</span>
        <span className="block text-xs text-muted mt-0.5">{provider.blurb}</span>
        {connection && (
          <span className="flex items-center gap-1.5 mt-1.5">
            <span className="inline-flex items-center px-2 py-[3px] rounded-md text-xs font-semibold bg-[rgb(52_211_153/0.14)] text-[#34D399]">Connected</span>
            {synced && <span className="text-xs text-muted-2">Synced {synced}</span>}
          </span>
        )}
      </span>
      {connection ? <Chevron /> : <span className="shrink-0 text-xs font-bold uppercase tracking-[0.08em] text-accent">Connect</span>}
    </button>
  )
}

function SoonList({ providers }) {
  const [open, setOpen] = useState(null)
  if (!providers.length) return null
  return (
    <div className="mt-3 pt-3 border-t border-divider">
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-2 mb-1">Coming soon</p>
      {providers.map(p => (
        <div key={p.id}>
          <button
            type="button"
            onClick={() => setOpen(o => (o === p.id ? null : p.id))}
            aria-expanded={open === p.id}
            className="w-full flex items-center justify-between gap-3 py-2 text-left"
          >
            <span className="text-sm text-muted">{p.name}</span>
            <TagPill tone="neutral">Soon</TagPill>
          </button>
          {open === p.id && <p className="text-xs text-muted-2 pb-2">{p.blurb}</p>}
        </div>
      ))}
    </div>
  )
}

function RemoveButton({ onRemove }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => { setBusy(true); await onRemove(); setBusy(false) }}
      className="w-full min-h-[44px] mt-3 text-sm font-semibold text-muted disabled:opacity-50"
    >
      {busy ? 'Removing…' : 'Remove'}
    </button>
  )
}

// ---------------------------------------------------------------------------

export default function Connections() {
  const navigate = useNavigate()
  const conn = useConnections()
  const { connections, loading, error, byProvider } = conn
  const hub = useMoneyHub()
  const [sheet, setSheet] = useState(null) // { type, provider }
  const close = () => setSheet(null)

  const remove = async provider => {
    const row = byProvider(provider.id)
    if (!row) return
    try {
      await conn.disconnect(row.id)
      toast.success(`${provider.name} removed`)
      close()
    } catch (err) { toast.error(err?.message || 'Could not remove it') }
  }

  const open = async provider => {
    if (provider.method === 'csv') {
      // First time: turn it on and go straight to the import. After that,
      // a small sheet offers another import or removing it.
      if (byProvider(provider.id)) return setSheet({ type: 'csv-info', provider })
      try {
        await conn.connect(provider.id)
        setSheet({ type: 'csv', provider })
      } catch (err) { toast.error(err?.message || 'Could not connect') }
      return
    }
    setSheet({ type: provider.method, provider })
  }

  const p = sheet?.provider
  const connectedRow = p ? byProvider(p.id) : null
  const removeButton = connectedRow ? <RemoveButton onRemove={() => remove(p)} /> : null

  return (
    <div
      className="mx-auto w-full max-w-[640px] px-4 pb-6 flex flex-col gap-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
    >
      <div className="flex items-center justify-between -my-2">
        <button type="button" onClick={() => navigate('/me')} className="min-h-[44px] text-sm font-semibold text-accent">
          ‹ Me
        </button>
        <button type="button" onClick={() => navigate('/setup')} className="min-h-[44px] text-sm font-semibold text-accent">
          Guided setup
        </button>
      </div>
      <AppHeader title="Connections" caption="Link the services that feed Vita" />

      {error && <p className="text-sm text-danger">{error}</p>}

      {loading ? (
        <SkeletonLoader count={3} height="h-40" />
      ) : (
        CATEGORIES.map(cat => {
          const all = providersIn(cat.id)
          const ready = all.filter(x => x.status === 'ready')
          const soon = all.filter(x => x.status !== 'ready')
          return (
            <Card key={cat.id}>
              <h2 className="text-[17px] font-semibold text-fg">{cat.title}</h2>
              <p className="text-sm text-muted mt-0.5">{cat.blurb}</p>
              <div className="mt-1">
                {ready.map(x => (
                  <ProviderRow key={x.id} provider={x} connection={byProvider(x.id)} onClick={() => open(x)} />
                ))}
              </div>
              <SoonList providers={soon} />
            </Card>
          )
        })
      )}

      <p className="text-xs text-muted-2 text-center px-4">
        Vita never asks for your bank or work logins. You can remove a connection at any time.
      </p>

      {/* email: alert emails through the person's own Gmail script */}
      {sheet?.type === 'email' && (
        <EmailAlertsSheet
          open
          onClose={close}
          provider={p}
          senders={[...new Set([...emailSenders(connections), ...(p.senders || [])])]}
          createToken={async () => {
            if (!connectedRow) await conn.connect(p.id)
            return hub.createToken()
          }}
        >
          {removeButton}
        </EmailAlertsSheet>
      )}

      {/* csv: import a file from any bank */}
      <BankCsvSheet
        open={sheet?.type === 'csv'}
        onClose={close}
        accounts={hub.accounts}
        onImported={() => { conn.refetch(); hub.refetch() }}
      />
      <BottomSheet open={sheet?.type === 'csv-info'} onClose={close} title={p?.name || ''}>
        <p className="text-sm text-muted">{p?.blurb}</p>
        {connectedRow?.last_sync_at && <p className="text-xs text-muted-2 mt-2">Last import {timeAgo(connectedRow.last_sync_at)}.</p>}
        <Button className="mt-4" full onClick={() => setSheet({ type: 'csv', provider: p })}>Import a file</Button>
        {removeButton}
      </BottomSheet>

      {/* rule: pay spotted in deposits by keyword */}
      <PayRuleSheet
        open={sheet?.type === 'rule'}
        onClose={close}
        provider={p}
        connection={connectedRow}
        onSave={async keywords => {
          try {
            await conn.connect(p.id, { ...(connectedRow?.settings || {}), keywords })
            toast.success('Saved')
            close()
          } catch (err) { toast.error(err?.message || 'Could not save') }
        }}
      >
        {removeButton}
      </PayRuleSheet>

      {/* paste: work notes pasted in or imported on the Sort screen */}
      <BottomSheet open={sheet?.type === 'paste'} onClose={close} title={p?.name || ''}>
        <PasteBody
          provider={p}
          connected={!!connectedRow}
          onConnect={async () => {
            try { await conn.connect(p.id); toast.success(`${p.name} connected`) } catch (err) { toast.error(err?.message || 'Could not connect') }
          }}
          onAddNow={async () => {
            try {
              if (!connectedRow) await conn.connect(p.id)
              navigate('/money/sort?import=1')
            } catch (err) { toast.error(err?.message || 'Could not connect') }
          }}
        />
        {removeButton}
      </BottomSheet>
    </div>
  )
}

// ---------------------------------------------------------------------------

function PayRuleSheet({ open, onClose, provider, connection, onSave, children }) {
  const [words, setWords] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setWords(connection?.settings?.keywords || provider?.defaults?.keywords || [])
    setDraft('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const add = e => {
    e?.preventDefault()
    const w = draft.trim()
    if (!w) return
    if (!words.some(x => x.toLowerCase() === w.toLowerCase())) setWords(ws => [...ws, w])
    setDraft('')
  }

  const save = async () => {
    setBusy(true)
    await onSave(words)
    setBusy(false)
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={provider?.name || 'Pay'}>
      <p className="text-sm text-muted">Deposits that contain one of these words count as pay.</p>
      <div className="flex flex-wrap gap-1.5 mt-3 min-h-[28px]">
        {words.length === 0 && <span className="text-xs text-muted-2">No words yet. Add one below.</span>}
        {words.map(w => (
          <span key={w} className="inline-flex items-center gap-0.5 pl-2.5 pr-0.5 rounded-md bg-card-2 text-sm font-semibold text-fg-2">
            {w}
            <button
              type="button"
              aria-label={`Remove ${w}`}
              onClick={() => setWords(ws => ws.filter(x => x !== w))}
              className="w-8 h-8 grid place-items-center rounded text-muted text-base"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form onSubmit={add} className="flex gap-2 mt-3">
        <input
          className={inputClass}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="A word on your pay deposits"
          aria-label="New word"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="shrink-0 h-[44px] px-4 rounded-[12px] bg-card-2 text-[15px] font-semibold text-fg disabled:opacity-40"
        >
          Add
        </button>
      </form>
      <p className="text-xs text-muted-2 mt-2">Try "payroll", your employer's name, or "direct deposit".</p>
      <Button className="mt-4" full disabled={busy || words.length === 0} onClick={save}>
        {busy ? 'Saving…' : 'Save'}
      </Button>
      {children}
    </BottomSheet>
  )
}

function PasteBody({ provider, connected, onConnect, onAddNow }) {
  const [busy, setBusy] = useState(false)
  if (!provider) return null
  const run = fn => async () => { setBusy(true); await fn(); setBusy(false) }
  return (
    <>
      <p className="text-sm text-muted">{provider.blurb}</p>
      <ol className="text-sm text-fg-2 flex flex-col gap-2 list-decimal pl-5 mt-3">
        <li>Copy your notes from {provider.id === 'work_notes' ? 'the app or spreadsheet' : provider.name}, or save them as a CSV file.</li>
        <li>Paste or import them on the Sort screen.</li>
        <li>Vita lines each amount up with what you paid, so you can see what is still owed back.</li>
      </ol>
      {connected ? (
        <p className="text-xs text-muted-2 mt-3">Connected. Add new notes whenever you have them.</p>
      ) : (
        <Button className="mt-4" full disabled={busy} onClick={run(onConnect)}>Connect</Button>
      )}
      <Button className="mt-2" variant="secondary" full disabled={busy} onClick={run(onAddNow)}>Add notes now</Button>
    </>
  )
}
