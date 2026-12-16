import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { getToday } from '../lib/helpers'
import {
  getMonthExpenses,
  isDiscretionary,
  sumAmounts,
  reconcileTotals,
  validateExpense,
  logAuditEntry,
} from '../lib/financeReconciliation'

// Every screen and sheet that calls useExpenses() keeps its own copy of the
// list. When one of them adds, edits or deletes an expense it says so on
// this event, and every other copy refetches, so a save from the quick-add
// sheet shows up on the page underneath it straight away.
const EXPENSES_CHANGED = 'vita:expenses-changed'
let nextInstance = 0

export function useExpenses() {
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [instance] = useState(() => ++nextInstance)

  // `quiet` refetches without the loading skeleton (a background refresh).
  const fetchExpenses = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true)
    let { data, error } = await supabase
      .from('expenses')
      // `tx` is the matching ledger row (Money Hub): it says whether the bank
      // reported this or you logged it, and on which account.
      .select('*, tx:money_transactions(source, source_ref, account_id)')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      // Never lose the list over the extra detail: fall back to plain rows.
      ;({ data, error } = await supabase
        .from('expenses')
        .select('*')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false }))
    }
    const rows = data || []
    setExpenses(rows)
    setLoading(false)
    logAuditEntry('fetch:expenses', {
      count: rows.length,
      ok: !error,
      error: error?.message || null,
    })
  }, [])

  useEffect(() => { fetchExpenses() }, [fetchExpenses])

  useEffect(() => {
    const onChange = e => { if (e.detail !== instance) fetchExpenses({ quiet: true }) }
    window.addEventListener(EXPENSES_CHANGED, onChange)
    return () => window.removeEventListener(EXPENSES_CHANGED, onChange)
  }, [fetchExpenses, instance])

  const announce = () => window.dispatchEvent(new CustomEvent(EXPENSES_CHANGED, { detail: instance }))

  const addExpense = async (expense) => {
    validateExpense(expense)
    const { error } = await supabase.from('expenses').insert(expense)
    if (error) throw error
    logAuditEntry('insert:expense', { category: expense.category, amount: expense.amount })
    await fetchExpenses({ quiet: true })
    announce()
  }

  const updateExpense = async (id, updates) => {
    validateExpense(updates)
    const { error } = await supabase.from('expenses').update(updates).eq('id', id)
    if (error) throw error
    logAuditEntry('update:expense', { id, category: updates.category, amount: updates.amount })
    await fetchExpenses({ quiet: true })
    announce()
  }

  const deleteExpense = async (id) => {
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) throw error
    logAuditEntry('delete:expense', { id })
    await fetchExpenses({ quiet: true })
    announce()
  }

  // Today totals (discretionary only — exclude reimbursable)
  const todayTotal = useMemo(() => {
    const today = getToday()
    return sumAmounts(expenses.filter(e => e.date === today && isDiscretionary(e)))
  }, [expenses])

  // Current-month slice — single source of truth shared with Budget tiles.
  const thisMonthExpenses = useMemo(() => {
    const now = new Date()
    return getMonthExpenses(expenses, now.getFullYear(), now.getMonth())
  }, [expenses])

  // Reconcile after every data change so drift is caught immediately.
  const reconciliation = useMemo(
    () => reconcileTotals(thisMonthExpenses, { source: 'useExpenses' }),
    [thisMonthExpenses]
  )

  const monthlyTotal = reconciliation.grandTotal
  const monthlyRecurringActual = useMemo(
    () => sumAmounts(thisMonthExpenses.filter(e => !isDiscretionary(e))),
    [thisMonthExpenses]
  )

  return {
    expenses,
    loading,
    addExpense,
    updateExpense,
    deleteExpense,
    todayTotal,
    monthlyTotal,
    monthlyRecurringActual,
    reconciliation,
    refetch: fetchExpenses,
  }
}
