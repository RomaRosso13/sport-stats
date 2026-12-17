import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'

// Mejoras · A2 + B5 — Partido en vivo y bitácora de jugadas.
// Las jugadas solo se escriben con funciones de la base de datos
// (start_live / record_play / undo_last_play): revisan permisos y suman los
// puntos del lado del servidor.

function invalidateMatchCaches() {
  invalidate('getMatchesByMatchDayIds')
  invalidate('getMatchById')
}

function firstRow(rows) {
  const row = Array.isArray(rows) ? rows[0] : rows
  if (!row) throw new Error('Sin respuesta del servidor')
  return row
}

const friendly = {
  '42501': 'No tienes permiso para capturar este partido',
  P0001: 'El partido ya terminó',
  P0002: 'No hay jugadas para deshacer'
}

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const err = new Error(friendly[error.code] || error.message || 'No se pudo guardar la jugada')
    err.code = error.code
    throw err
  }
  invalidateMatchCaches()
  return firstRow(data)
}

/** Marca el partido como en vivo (0–0 si no tenía marcador). */
export function startLive(matchId) {
  return call('start_live', { p_match: Number(matchId) })
}

/** kind: 'td' | 'pat1' | 'pat2' | 'safety'; side: 'local' | 'visit'; period: 1 | 2 | null */
export function recordPlay(matchId, side, kind, period = null) {
  return call('record_play', { p_match: Number(matchId), p_side: side, p_kind: kind, p_period: period })
}

export function undoLastPlay(matchId) {
  return call('undo_last_play', { p_match: Number(matchId) })
}

export async function getPlaysByMatch(matchId) {
  return runQuery(
    supabase
      .from('MatchPlay')
      .select('id, side, kind, points, period, local_after, visit_after, created_at')
      .eq('match_id', matchId)
      .order('id', { ascending: true })
  )
}

/** Avisa cada vez que cambia ese partido (marcador, estado, en vivo). */
export function subscribeMatch(matchId, onChange) {
  const channel = supabase
    .channel(`match-${matchId}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'Match', filter: `id=eq.${matchId}` }, payload => {
      invalidateMatchCaches()
      onChange(payload.new)
    })
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

/** Avisa cuando cambia cualquier partido de esas jornadas (máx. 100). */
export function subscribeMatchdays(matchdayIds, onChange) {
  const ids = [...new Set(matchdayIds.map(String))].slice(0, 100)
  if (!ids.length) return () => {}
  const channel = supabase
    .channel(`matchdays-${ids.join('-').slice(0, 60)}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'Match', filter: `matchday_id=in.(${ids.join(',')})` }, payload => {
      invalidateMatchCaches()
      onChange(payload.new)
    })
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}
