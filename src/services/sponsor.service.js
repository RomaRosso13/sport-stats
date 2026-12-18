import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { cached, invalidate } from '../utils/queryCache'

// Mejoras · D3 — Patrocinadores de la liga.

export async function getSponsorsByLeagueId(leagueId) {
  return cached('getSponsorsByLeagueId', [leagueId], () =>
    runQuery(
      supabase
        .from('Sponsor')
        .select('*')
        .eq('league_id', leagueId)
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
    )
  )
}

/** Sin la tabla (script sin correr) o sin conexión: lista vacía. */
export async function getActiveSponsors(leagueId) {
  try {
    const rows = await getSponsorsByLeagueId(leagueId)
    return (rows || []).filter(s => s.active)
  } catch {
    return []
  }
}

export async function saveSponsor(sponsor) {
  const { id, ...fields } = sponsor
  const query = id
    ? supabase.from('Sponsor').update(fields).eq('id', id).select().single()
    : supabase.from('Sponsor').insert([fields]).select().single()
  const result = await runQuery(query, 'No se pudo guardar el patrocinador')
  invalidate('getSponsorsByLeagueId')
  return result
}

export async function deleteSponsor(id) {
  const result = await runQuery(supabase.from('Sponsor').delete().eq('id', id), 'No se pudo eliminar el patrocinador')
  invalidate('getSponsorsByLeagueId')
  return result
}

export async function reorderSponsors(ids) {
  await Promise.all(ids.map((id, i) => runQuery(supabase.from('Sponsor').update({ sort_order: i }).eq('id', id))))
  invalidate('getSponsorsByLeagueId')
}
