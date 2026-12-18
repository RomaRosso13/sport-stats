import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'

// Mejoras · B6 — Disciplina: sanciones a jugadores y comentarios del
// partido. Se escriben solo con funciones de la base de datos
// (add_sanction / remove_sanction / set_match_notes), que revisan permisos.

const SANCTION_SELECT = 'id, match_id, player_id, team_id, kind, reason, note, period, created_at, player:player_id ( id, name, number )'

export function getSanctionsByMatchIds(matchIds) {
  const ids = [...new Set((matchIds || []).filter(Boolean))]
  if (!ids.length) return Promise.resolve([])
  return runQuery(supabase.from('MatchSanction').select(SANCTION_SELECT).in('match_id', ids).order('created_at', { ascending: true }))
}

export function getSanctionsByPlayer(playerId) {
  return runQuery(supabase.from('MatchSanction').select('id, match_id, kind, reason, created_at').eq('player_id', playerId))
}

const friendly = {
  '42501': 'No tienes permiso para capturar este partido',
  P0001: 'El partido ya terminó',
  P0002: 'No se encontró la sanción'
}

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const err = new Error(friendly[error.code] || error.message || 'No se pudo guardar')
    err.code = error.code
    throw err
  }
  return data
}

export async function addSanction({ matchId, playerId, kind, reason, note = null, period = null }) {
  const row = await call('add_sanction', {
    p_match: Number(matchId), p_player: Number(playerId), p_kind: kind, p_reason: reason, p_note: note, p_period: period
  })
  return Array.isArray(row) ? row[0] : row
}

export function removeSanction(id) {
  return call('remove_sanction', { p_id: Number(id) })
}

export async function setMatchNotes(matchId, notes) {
  await call('set_match_notes', { p_match: Number(matchId), p_notes: notes })
  invalidate('getMatchesByMatchDayIds')
  invalidate('getMatchById')
}
