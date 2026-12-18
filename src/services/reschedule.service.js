import { supabase } from '../libs/supabase'
import { invalidate } from '../utils/queryCache'

// Mejoras · B3 — Posponer, reprogramar, forfeit y recorrer el calendario.
// Todo pasa por funciones de la base de datos (2026-12-17_reschedule.sql),
// que revisan permisos: posponer lo puede hacer el árbitro (Staff); lo demás
// solo el Admin.

const friendly = {
  '42501': 'No tienes permiso para hacer esto',
  P0001: 'El partido ya tiene resultado',
  P0002: 'No se encontró el partido'
}

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const missing = error.code === 'PGRST202' || /Could not find the function/i.test(error.message || '')
    const err = new Error(missing
      ? 'Falta correr el script 2026-12-17_reschedule.sql en Supabase.'
      : (error.code === '22023' || error.code === 'P0001' ? error.message : friendly[error.code]) || error.message || 'No se pudo guardar')
    err.code = error.code
    throw err
  }
  invalidate('getMatchesByMatchDayIds')
  invalidate('getMatchById')
  invalidate('getMatchDaysByCategoryId')
  invalidate('getMatchDaysByCategoryIds')
  return data
}

export function postponeMatch(matchId, reason, note = null) {
  return call('postpone_match', { p_match: Number(matchId), p_reason: reason, p_note: note })
}

export function unpostponeMatch(matchId) {
  return call('unpostpone_match', { p_match: Number(matchId) })
}

export function rescheduleMatch(matchId, { date, hour, branchId = null, fieldId = null }) {
  return call('reschedule_match', {
    p_match: Number(matchId),
    p_date: date,
    p_hour: hour,
    p_branch: branchId ? Number(branchId) : null,
    p_field: fieldId ? Number(fieldId) : null
  })
}

/** absent: 'local' | 'visit' | 'both' (quién no se presentó). */
export function forfeitMatch(matchId, absent, note = null) {
  return call('forfeit_match', { p_match: Number(matchId), p_absent: absent, p_note: note })
}

/** changes: [{ ids: [matchdayId…], from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }] */
export function shiftMatchdays(changes) {
  return call('shift_matchdays', { p_changes: changes })
}
