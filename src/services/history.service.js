import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { cached, invalidate } from '../utils/queryCache'

// Mejoras · A8 — Historia. SeasonResult es la foto fija que se guarda al
// cerrar una temporada; la página pública de Historia y los historiales de
// los perfiles solo leen de aquí.

export async function getSeasonResultsByLeague(leagueId) {
  return cached('getSeasonResultsByLeague', [leagueId], () =>
    runQuery(
      supabase
        .from('SeasonResult')
        .select('*')
        .eq('league_id', leagueId)
        .order('ended_on', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
    )
  )
}

function rpcError(error, fallback) {
  const messages = {
    '42501': 'Solo un administrador de la liga puede hacer esto',
    P0002: 'No se encontró la temporada',
    '22023': error?.message
  }
  return new Error(messages[error?.code] || error?.message || fallback)
}

function invalidateSeasonStuff() {
  invalidate('getSeasonResultsByLeague')
  invalidate('getSeasonsByLeagueId')
  invalidate('getActiveSeasonsByLeagueId')
  invalidate('getCategoriesBySeasonId')
  invalidate('getActiveCategoriesBySeasonId')
  invalidate('getTeamsByCategoryId')
  invalidate('getTeamsByCategoryIds')
}

/** Nueva temporada con las mismas categorías, divisiones, equipos y rosters (ya ligados). */
export async function copySeason(sourceSeasonId, name, circuit, copyPlayers = true) {
  const { data, error } = await supabase.rpc('copy_season', {
    p_source: Number(sourceSeasonId),
    p_name: name,
    p_circuit: circuit || null,
    p_copy_players: copyPlayers
  })
  if (error) throw rpcError(error, 'No se pudo crear la temporada')
  invalidateSeasonStuff()
  const season = await runQuery(supabase.from('Season').select('*').eq('id', data).single())
  await copyPlayoffSpots(sourceSeasonId, data).catch(err => console.error(err))
  return season
}

// Mejoras · C2 — "Clasifican N" de cada categoría pasa a la temporada nueva
// (copy_season no lo conoce). Se empareja por nombre de categoría.
async function copyPlayoffSpots(fromSeasonId, toSeasonId) {
  const [from, to] = await Promise.all([
    runQuery(supabase.from('Category').select('*').eq('season_id', fromSeasonId)),
    runQuery(supabase.from('Category').select('id, type').eq('season_id', toSeasonId))
  ])
  const spotsByType = new Map((from || []).filter(c => c.playoff_spots).map(c => [c.type, c.playoff_spots]))
  await Promise.all((to || [])
    .filter(c => spotsByType.has(c.type))
    .map(c => runQuery(supabase.from('Category').update({ playoff_spots: spotsByType.get(c.type) }).eq('id', c.id))))
  invalidate('getCategoriesBySeasonId')
  invalidate('getActiveCategoriesBySeasonId')
}

/** pairs = { teams: [[nuevo, anterior]], players: [[nuevo, anterior]] } */
export async function linkSeasonHistory(seasonId, previousSeasonId, pairs) {
  const { data, error } = await supabase.rpc('link_season_history', {
    p_season: Number(seasonId),
    p_previous: Number(previousSeasonId),
    p_pairs: pairs
  })
  if (error) throw rpcError(error, 'No se pudo ligar el historial')
  invalidateSeasonStuff()
  return data
}

export async function closeSeason(seasonId, results) {
  const { error } = await supabase.rpc('close_season', { p_season: Number(seasonId), p_results: results })
  if (error) throw rpcError(error, 'No se pudo cerrar la temporada')
  invalidateSeasonStuff()
}

export async function reopenSeason(seasonId) {
  const { error } = await supabase.rpc('reopen_season', { p_season: Number(seasonId) })
  if (error) throw rpcError(error, 'No se pudo reabrir la temporada')
  invalidateSeasonStuff()
}

export async function updateSeasonCircuit(seasonId, circuit) {
  const result = await runQuery(
    supabase.from('Season').update({ circuit: circuit?.trim() || null }).eq('id', seasonId).select().single(),
    'No se pudo guardar el circuito'
  )
  invalidateSeasonStuff()
  return result
}

// Llaves de carrera de los jugadores de unos equipos (para la foto fija al
// cerrar; aparte de las consultas públicas para no tocarlas).
export async function getCareerKeysByTeamIds(teamIds) {
  const ids = [...new Set((teamIds || []).filter(Boolean))]
  if (!ids.length) return {}
  const rows = await runQuery(supabase.from('Player').select('id, career_key').in('team_id', ids))
  return Object.fromEntries((rows || []).map(r => [r.id, r.career_key]))
}

export async function getPlayerCareerKey(playerId) {
  const { data, error } = await supabase.from('Player').select('career_key').eq('id', playerId).maybeSingle()
  if (error) return null
  return data?.career_key || null
}

// Equipos y jugadores de una temporada (para ligar historial).
export async function getSeasonRoster(seasonId) {
  const categories = await runQuery(supabase.from('Category').select('id, type').eq('season_id', seasonId))
  const catIds = (categories || []).map(c => c.id)
  if (!catIds.length) return { categories: [], teams: [] }
  const teams = await runQuery(
    supabase.from('Team').select('id, name, category_id, primary_color, lineage_key, Player (id, name, number, career_key)').in('category_id', catIds)
  )
  return { categories: categories || [], teams: teams || [] }
}
