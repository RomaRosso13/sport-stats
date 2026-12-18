import { supabase } from '../libs/supabase'
import { deleteTeam } from './team.service'
import { deletePlayer } from './player.service'

// Mejoras · B11 — Deshacer una importación de Excel (B8): borra los equipos
// nuevos y los jugadores que se sumaron a equipos que ya existían. Solo se
// permite mientras nada de eso tenga partidos, estadísticas ni asistencia.

const count = async (query) => {
  const { count: n, error } = await query
  if (error) throw error
  return n || 0
}

export async function getImportActivity(teamIds, playerIds) {
  const teams = teamIds.map(Number)
  const players = playerIds.map(Number)
  const [matches, stats, attendance] = await Promise.all([
    teams.length
      ? count(supabase.from('Match').select('id', { count: 'exact', head: true }).or(`local_team_id.in.(${teams.join(',')}),visit_team_id.in.(${teams.join(',')})`))
      : 0,
    players.length ? count(supabase.from('IndividualStats').select('id', { count: 'exact', head: true }).in('player_id', players)) : 0,
    players.length ? count(supabase.from('MatchAttendance').select('id', { count: 'exact', head: true }).in('player_id', players)) : 0
  ])
  return { matches, stats, attendance }
}

/**
 * @param {{ teamIds: (number|string)[], addedPlayerIds: (number|string)[], allPlayerIds: (number|string)[] }} created
 *   teamIds: equipos nuevos · addedPlayerIds: jugadores sumados a equipos existentes ·
 *   allPlayerIds: todos los jugadores creados (para revisar actividad).
 */
export async function undoTeamImport({ teamIds, addedPlayerIds, allPlayerIds }) {
  const activity = await getImportActivity(teamIds, allPlayerIds)
  if (activity.matches) throw new Error(`Ya hay ${activity.matches} partido${activity.matches === 1 ? '' : 's'} con estos equipos`)
  if (activity.stats || activity.attendance) throw new Error('Ya se capturaron estadísticas o asistencia de estos jugadores')

  for (const id of addedPlayerIds) await deletePlayer(id)
  // deleteTeam también borra a sus jugadores.
  for (const id of teamIds) await deleteTeam(id)
}
