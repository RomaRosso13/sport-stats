import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'

// Mejoras · A10 — Quiniela. Todo pasa por funciones de la base de datos
// (2026-12-18_quiniela.sql); las tablas no se leen directo.

async function call(fn, args, fallback = 'No se pudo completar') {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const missing = error.code === 'PGRST202' || /Could not find the function/i.test(error.message || '')
    const err = new Error(missing
      ? 'Falta correr el script 2026-12-18_quiniela.sql en Supabase.'
      : (['22023', '23505', 'P0001', 'P0002', 'P0003'].includes(error.code) ? error.message : null) || (error.code === '42501' ? 'No tienes permiso para hacer esto' : fallback))
    err.code = error.code
    throw err
  }
  return data
}

/** Crea el apodo; regresa { player_id, token, nickname }. */
export function joinQuiniela(leagueId, nickname) {
  return call('quiniela_join', { p_league: Number(leagueId), p_nickname: nickname }, 'No se pudo registrar el apodo')
}

export async function getMyPicks(session) {
  return (await call('quiniela_my_picks', { p_player: session.playerId, p_token: session.token })) || []
}

/** picks: [{ match_id, pick: 'local'|'visit'|null, local_score, visit_score }] → { saved, locked } */
export function savePicks(session, picks) {
  return call('quiniela_save_picks', { p_player: session.playerId, p_token: session.token, p_picks: picks }, 'No se pudo guardar tu quiniela')
}

export async function getCrowd(matchIds) {
  if (!matchIds.length) return []
  return (await call('quiniela_crowd', { p_matches: matchIds.map(Number) })) || []
}

/** date (YYYY-MM-DD) = una jornada; null = toda la temporada. */
export async function getLeaderboard(seasonId, date = null) {
  return (await call('quiniela_leaderboard', { p_season: Number(seasonId), p_date: date })) || []
}

// --- Admin ---------------------------------------------------------------
export async function getQuinielaPlayers(seasonId) {
  return (await call('quiniela_admin_players', { p_season: Number(seasonId) })) || []
}

export function setQuinielaPlayerHidden(playerId, hidden) {
  return call('quiniela_set_hidden', { p_player: playerId, p_hidden: hidden }, 'No se pudo actualizar el apodo')
}

export async function updateLeagueQuinielaConfig(leagueId, { enabled, playoffs, lock }) {
  const result = await runQuery(
    supabase.from('League')
      .update({ quiniela_enabled: enabled, quiniela_playoffs: playoffs, quiniela_lock: lock })
      .eq('id', leagueId).select().single(),
    'No se pudo guardar la quiniela'
  )
  invalidate('getLeagueBySlug')
  return result
}
