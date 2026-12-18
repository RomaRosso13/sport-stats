import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'
import { getTeamsByCategoryId } from './team.service'
import { getMatchDaysByCategoryId } from './matchday.service'
import { getMatchesByMatchDayIds } from './match.service'
import { getAttendanceByMatchIds } from './attendance.service'
import { getSanctionsByMatchIds } from './discipline.service.js'

// Mejoras · B7 — Elegibilidad para playoffs. La regla vive en
// League.eligibility; el cálculo lo hace utils/eligibility.ts con lo que
// carga getEligibilityData (todo de UNA categoría).

export async function updateLeagueEligibility(leagueId, rules) {
  const result = await runQuery(
    supabase.from('League').update({ eligibility: rules }).eq('id', leagueId).select().single(),
    'No se pudieron guardar las reglas'
  )
  invalidate('getLeagueBySlug')
  return result
}

export async function getEligibilityData(categoryId) {
  const [teams, matchdays] = await Promise.all([getTeamsByCategoryId(categoryId), getMatchDaysByCategoryId(categoryId)])
  const mdIds = (matchdays || []).map(md => md.id)
  const matches = mdIds.length ? await getMatchesByMatchDayIds(mdIds) : []
  const matchIds = (matches || []).map(m => m.id)
  const playerIds = (teams || []).flatMap(t => (t.Player || []).map(p => p.id))

  const [attendance, sanctions, pardons, registered] = await Promise.all([
    matchIds.length ? getAttendanceByMatchIds(matchIds) : [],
    getSanctionsByMatchIds(matchIds),
    matchIds.length
      ? runQuery(supabase.from('SuspensionPardon').select('match_id, player_id').in('match_id', matchIds), 'No se pudieron leer los perdones')
      : [],
    playerIds.length
      ? runQuery(supabase.from('Player').select('id, created_at').in('id', playerIds), 'No se pudieron leer los jugadores')
      : []
  ])

  return {
    teams: teams || [],
    matches: matches || [],
    attendance: attendance || [],
    sanctions: sanctions || [],
    pardons: pardons || [],
    registeredAt: Object.fromEntries((registered || []).map(p => [String(p.id), p.created_at]))
  }
}

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para hacer esto' : error.message || 'No se pudo guardar')
  return data
}

export function setSuspensionPardon(matchId, playerId, on) {
  return call('eligibility_pardon', { p_match: Number(matchId), p_player: Number(playerId), p_on: on })
}

/** Deja en la actividad de la liga que se registró a alguien no elegible. */
export function logIneligibleOverride(matchId, playerId, reason) {
  return call('eligibility_log_override', { p_match: Number(matchId), p_player: Number(playerId), p_reason: reason })
}
