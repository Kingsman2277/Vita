import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { newToken, sha256Hex } from '../lib/moneyHub'

// Data for the Money Hub: accounts with a starting balance, bank-alert and
// manual transactions (live through Supabase realtime), money owed to the
// user, and the existing recurring bills.
export function useMoneyHub() {
  const [accounts, setAccounts] = useState([])
  const [transactions, setTransactions] = useState([])
  const [owed, setOwed] = useState([])
  const [recurring, setRecurring] = useState([])
  const [connected, setConnected] = useState(null) // { last_used_at } | null
  const [loading, setLoading] = useState(true)
  const [lastEvent, setLastEvent] = useState(null)

  const fetchAll = useCallback(async () => {
    const since = new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString()
    const [a, t, o, r, k] = await Promise.all([
      supabase.from('money_accounts').select('*').order('created_at'),
      supabase.from('money_transactions').select('*').gte('occurred_at', since).order('occurred_at', { ascending: false }),
      supabase.from('money_owed').select('*').order('opened_on', { ascending: true }),
      supabase.from('recurring_expenses').select('*').order('day_of_month'),
      supabase.from('ingest_tokens').select('created_at,last_used_at,phone_token_hash,phone_last_used_at').maybeSingle(),
    ])
    setAccounts(a.data || [])
    setTransactions(t.data || [])
    setOwed(o.data || [])
    setRecurring(r.data || [])
    setConnected(k.data || null)
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  // An expense saved anywhere also lands here (the database adds it to the
  // ledger), so refresh when one changes.
  useEffect(() => {
    const onChange = e => { if (e.detail !== 'money-hub') fetchAll() }
    window.addEventListener('vita:expenses-changed', onChange)
    return () => window.removeEventListener('vita:expenses-changed', onChange)
  }, [fetchAll])

  // Ledger edits can add, change or remove the matching expense too.
  const announce = () => window.dispatchEvent(new CustomEvent('vita:expenses-changed', { detail: 'money-hub' }))

  // Live: a new bank alert lands → it shows up without a refresh.
  useEffect(() => {
    let channel
    let cancelled = false
    supabase.auth.getUser().then(({ data }) => {
      const uid = data?.user?.id
      if (!uid || cancelled) return
      channel = supabase
        .channel(`money-hub-${uid}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'money_transactions', filter: `user_id=eq.${uid}` },
          payload => {
            setLastEvent({ at: Date.now(), row: payload.new })
            fetchAll()
          },
        )
        .subscribe()
    })
    return () => {
      cancelled = true
      if (channel) supabase.removeChannel(channel)
    }
  }, [fetchAll])

  const saveAccount = async ({ id, kind, name, starting_balance, card_last4 }) => {
    const row = { kind, name, institution: 'CIBC', starting_balance: Number(starting_balance), starting_at: new Date().toISOString() }
    if (card_last4 !== undefined) row.card_last4 = card_last4 || null
    const q = id
      ? supabase.from('money_accounts').update(row).eq('id', id)
      : supabase.from('money_accounts').insert(row)
    const { error } = await q
    if (error) throw error
    await fetchAll()
  }

  const addTransaction = async tx => {
    const { error } = await supabase.from('money_transactions').insert({ source: 'manual', ...tx })
    if (error) throw error
    await fetchAll()
    announce()
  }

  const updateTransaction = async (id, updates) => {
    const { error } = await supabase.from('money_transactions').update(updates).eq('id', id)
    if (error) throw error
    await fetchAll()
    announce()
  }

  const deleteTransaction = async id => {
    const { error } = await supabase.from('money_transactions').delete().eq('id', id)
    if (error) throw error
    await fetchAll()
    announce()
  }

  const addOwed = async item => {
    const { error } = await supabase.from('money_owed').insert(item)
    if (error) throw error
    await fetchAll()
  }

  const updateOwed = async (id, updates) => {
    const { error } = await supabase.from('money_owed').update(updates).eq('id', id)
    if (error) throw error
    await fetchAll()
  }

  const markPaid = id => updateOwed(id, { status: 'paid', paid_at: new Date().toISOString() })

  // Makes a fresh connection token. Only its hash is stored; the plain token
  // is returned once so it can go straight into the Gmail script.
  const createToken = async () => {
    const token = newToken()
    const token_hash = await sha256Hex(token)
    const { error } = await supabase.from('ingest_tokens').upsert({ token_hash }, { onConflict: 'user_id' })
    if (error) throw error
    await fetchAll()
    return token
  }

  // A second key just for the iPhone automation that forwards CIBC texts.
  // Making it never touches the Zapier key.
  const createPhoneToken = async () => {
    const token = newToken()
    const phone_token_hash = await sha256Hex(token)
    const { error } = connected
      ? await supabase.from('ingest_tokens').update({ phone_token_hash, phone_last_used_at: null }).not('user_id', 'is', null)
      : await supabase.from('ingest_tokens').insert({ token_hash: await sha256Hex(newToken()), phone_token_hash })
    if (error) throw error
    await fetchAll()
    return token
  }

  return {
    accounts, transactions, owed, recurring, connected, loading, lastEvent, createPhoneToken,
    refetch: fetchAll, saveAccount, addTransaction, updateTransaction, deleteTransaction,
    addOwed, updateOwed, markPaid, createToken,
  }
}
