import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { providerById } from '../lib/connectors'

// The current person's connections (rows of the `connections` table).
export function useConnections() {
  const [connections, setConnections] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchAll = useCallback(async () => {
    const { data, error: err } = await supabase.from('connections').select('*').order('created_at')
    if (err) setError(err.message)
    setConnections(data || [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  // Turn a provider on (or update its settings if it is already on).
  const connect = async (providerId, settings) => {
    const p = providerById(providerId)
    if (!p) throw new Error('Unknown provider')
    const row = { provider: p.id, category: p.category, settings: settings ?? p.defaults ?? {} }
    const { error: err } = await supabase.from('connections').upsert(row, { onConflict: 'user_id,provider' })
    if (err) throw err
    await fetchAll()
  }

  const updateSettings = async (id, settings) => {
    const { error: err } = await supabase.from('connections').update({ settings }).eq('id', id)
    if (err) throw err
    await fetchAll()
  }

  const markSynced = async providerId => {
    await supabase.from('connections').update({ last_sync_at: new Date().toISOString() }).eq('provider', providerId)
    await fetchAll()
  }

  const disconnect = async id => {
    const { error: err } = await supabase.from('connections').delete().eq('id', id)
    if (err) throw err
    await fetchAll()
  }

  const byProvider = id => connections.find(c => c.provider === id) || null

  return { connections, loading, error, refetch: fetchAll, connect, updateSettings, markSynced, disconnect, byProvider }
}
