import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'

// Mejoras · B1.2 — Actividad reciente. La tabla ActivityLog la llenan
// disparadores en Supabase (supabase/sql/2026-12-17_activity_log.sql); la app
// solo la lee. Solo administradores de la liga pueden verla (RLS).

const COLUMNS = 'id, actor_user_id, actor_name, action, entity, entity_id, summary, link, count, created_at, updated_at'

export async function getRecentActivity(leagueId, limit = 10) {
  return runQuery(
    supabase
      .from('ActivityLog')
      .select(COLUMNS)
      .eq('league_id', leagueId)
      .order('updated_at', { ascending: false })
      .limit(limit),
    'No se pudo cargar la actividad'
  )
}

// Historial con filtros. `before`: updated_at del último renglón mostrado
// (para "Cargar más").
export async function getActivityPage(leagueId, { before = null, actorId = null, entity = null, from = null, to = null, limit = 40 } = {}) {
  let query = supabase
    .from('ActivityLog')
    .select(COLUMNS)
    .eq('league_id', leagueId)
    .order('updated_at', { ascending: false })
    .limit(limit)

  if (before) query = query.lt('updated_at', before)
  if (actorId === 'system') query = query.is('actor_user_id', null)
  else if (actorId) query = query.eq('actor_user_id', actorId)
  if (Array.isArray(entity) && entity.length) query = query.in('entity', entity)
  else if (entity) query = query.eq('entity', entity)
  if (from) query = query.gte('updated_at', `${from}T00:00:00`)
  if (to) query = query.lte('updated_at', `${to}T23:59:59`)

  return runQuery(query, 'No se pudo cargar la actividad')
}

// Avisa cuando alguien más registra algo (para refrescar sin recargar).
export function subscribeActivity(leagueId, onChange) {
  const channel = supabase
    .channel(`activity-${leagueId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ActivityLog', filter: `league_id=eq.${leagueId}` }, () => onChange())
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}
