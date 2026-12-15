import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export function useGoals() {
  const [goals, setGoals] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchGoals = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('goals')
      .select('*')
      .order('created_at', { ascending: false })
    setGoals(data || [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchGoals() }, [fetchGoals])

  const saveGoal = async (goal) => {
    const existing = goals.find(g => g.type === goal.type)
    if (existing) {
      const { error } = await supabase
        .from('goals')
        .update({ data: goal.data, target_date: goal.target_date })
        .eq('id', existing.id)
      if (error) throw error
    } else {
      const { error } = await supabase.from('goals').insert(goal)
      if (error) throw error
    }
    await fetchGoals()
  }

  // Your own goals on Vision (a trip, a car, a first 5k). There can be
  // many, so these go by id; body and financial stay one of each.
  // Needs supabase-vision-goals-migration.sql, which lets type be 'custom'.
  const addGoal = async ({ data, target_date }) => {
    const { error } = await supabase.from('goals').insert({ type: 'custom', data, target_date: target_date || null })
    if (error) throw friendlyGoalError(error)
    await fetchGoals()
  }

  const updateGoal = async (id, { data, target_date }) => {
    const { error } = await supabase.from('goals').update({ data, target_date: target_date || null }).eq('id', id)
    if (error) throw friendlyGoalError(error)
    await fetchGoals()
  }

  const deleteGoal = async (id) => {
    const { error } = await supabase.from('goals').delete().eq('id', id)
    if (error) throw error
    await fetchGoals()
  }

  const bodyGoal = goals.find(g => g.type === 'body')
  const financialGoal = goals.find(g => g.type === 'financial')
  // Oldest first, so a new goal joins the end of the list.
  const customGoals = goals.filter(g => g.type === 'custom').reverse()

  return { goals, loading, saveGoal, addGoal, updateGoal, deleteGoal, bodyGoal, financialGoal, customGoals, refetch: fetchGoals }
}

// Before the migration runs, the database only knows body and financial
// goals; say that plainly instead of showing a Postgres constraint name.
function friendlyGoalError(error) {
  if (/goals_type_check|violates check constraint/i.test(error?.message || '')) {
    return new Error("Your own goals need a one-time database update before they can be saved.")
  }
  return error
}
