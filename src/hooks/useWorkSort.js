import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { stripWorkTag } from '../lib/workSort'

const WINDOW_DAYS = 120

// Data for the Sort tab: recent expenses (to sort and to track), the
// reimbursements noted in the person's work app or notes, and pay deposits
// from the money hub.
export function useWorkSort() {
  const [expenses, setExpenses] = useState([])
  const [claims, setClaims] = useState([])
  const [pays, setPays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchAll = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_DAYS * 86400000)
    const sinceDay = since.toISOString().slice(0, 10)
    const [e, c, p] = await Promise.all([
      supabase.from('expenses').select('*').gte('date', sinceDay)
        .order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('work_claims').select('*').gte('claimed_on', sinceDay).order('claimed_on', { ascending: false }),
      supabase.from('money_transactions').select('id, amount, occurred_at, merchant')
        .eq('category', 'pay').eq('direction', 'in').gte('occurred_at', since.toISOString())
        .order('occurred_at', { ascending: false }),
    ])
    const firstError = e.error || c.error || p.error
    setError(firstError ? firstError.message : null)
    setExpenses(e.data || [])
    setClaims(c.data || [])
    setPays(p.data || [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const patchLocal = (id, updates) =>
    setExpenses(list => list.map(x => (x.id === id ? { ...x, ...updates } : x)))

  // Optimistic: the card moves at once; a failed save puts it back.
  const sortExpense = async (expense, purpose) => {
    const work = purpose === 'work'
    const updates = {
      is_recurring: work,
      sorted_at: new Date().toISOString(),
      note: work ? expense.note : stripWorkTag(expense.note),
    }
    const before = { is_recurring: expense.is_recurring, sorted_at: expense.sorted_at, note: expense.note }
    patchLocal(expense.id, updates)
    const { error: err } = await supabase.from('expenses').update(updates).eq('id', expense.id)
    if (err) { patchLocal(expense.id, before); throw err }
    return before
  }

  const restore = async (id, before) => {
    patchLocal(id, before)
    const { error: err } = await supabase.from('expenses').update(before).eq('id', id)
    if (err) throw err
  }

  const setReimbursed = async (ids, day) => {
    for (const id of ids) patchLocal(id, { reimbursed_on: day })
    const { error: err } = await supabase.from('expenses').update({ reimbursed_on: day }).in('id', ids)
    if (err) { await fetchAll(); throw err }
  }

  // `source` is the connected work provider's claimSource (see connectors.js).
  const addClaims = async (rows, source = 'work_notes') => {
    if (!rows.length) return
    const { error: err } = await supabase.from('work_claims').insert(rows.map(r => ({ source, ...r })))
    if (err) throw err
    await fetchAll()
  }

  const deleteClaim = async id => {
    const { error: err } = await supabase.from('work_claims').delete().eq('id', id)
    if (err) throw err
    setClaims(list => list.filter(c => c.id !== id))
  }

  return { expenses, claims, pays, loading, error, refetch: fetchAll, sortExpense, restore, setReimbursed, addClaims, deleteClaim }
}

// Just the number still to sort, for the nudge on Home.
export function useUnsortedCount() {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let alive = true
    supabase.from('expenses').select('id', { count: 'exact', head: true }).is('sorted_at', null)
      .then(({ count: n }) => { if (alive) setCount(n || 0) })
    return () => { alive = false }
  }, [])
  return count
}
