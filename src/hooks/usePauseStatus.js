import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Whether the signed-in account is paused for maintenance.
 *
 * Reads the user's own user_profiles row (allowed by RLS). Fails open:
 * if the row or the column is missing, or the request errors, the account
 * is treated as not paused, so a database hiccup never locks anyone out.
 *
 * Re-checks whenever the app comes back to the foreground, so a paused
 * user who leaves the app open sees it come back once the pause is lifted.
 */
export function usePauseStatus(userId) {
  const [paused, setPaused] = useState(false)
  // Which user the current answer belongs to. Loading until it matches, so
  // the app never renders for a frame before the first check comes back.
  const [checkedFor, setCheckedFor] = useState(null)

  const check = useCallback(async () => {
    if (!userId) {
      setPaused(false)
      setCheckedFor(null)
      return false
    }
    const { data, error } = await supabase
      .from('user_profiles')
      .select('paused')
      .eq('user_id', userId)
      .maybeSingle()
    const next = !error && data?.paused === true
    if (error) {
      // eslint-disable-next-line no-console
      console.warn('[pause status] fetch failed:', error.message)
    }
    setPaused(next)
    setCheckedFor(userId)
    return next
  }, [userId])

  useEffect(() => {
    check()
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [check])

  const loading = !!userId && checkedFor !== userId
  return { paused: paused && !loading, loading, recheck: check }
}
