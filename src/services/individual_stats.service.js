import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { cached, invalidate } from '../utils/queryCache'
import { STAT_KEYS, ALL_STAT_KEYS } from '../constants/statFields'
import { isScrimmage } from '../utils/matchStages'

const STATS_SELECT = `
  *,
  player:player_id (
    id,
    name,
    number,
    image_url,
    active
  ),
  team:team_id (
    id,
    name,
    logo_url,
    primary_color,
    division_id
  ),
  match:match_id (
    type,
    date,
    local_team:local_team_id (id, name, logo_url),
    visit_team:visit_team_id (id, name, logo_url)
  )
`

// Totales/líderes de temporada: los partidos de scrimmage se excluyen aquí
// (no en getIndividualStatsByMatchId) para que el editor de un partido
// puntual siga pudiendo capturar sus estadísticas normalmente.
export async function getIndividualStatsByCategory(categoryId) {
  const rows = await cached('getIndividualStatsByCategory', [categoryId], () =>
    runQuery(
      supabase
        .from('IndividualStats')
        .select(STATS_SELECT)
        .eq('category_id', categoryId)
    )
  )

  return (rows || []).filter(row => !isScrimmage(row.match?.type) && row.player?.active !== false)
}

// Para el ranking general de TODA la liga (todas las categorías/divisiones
// de la temporada a la vez) — ej. "campeón de campeones" en Estadísticas.
export async function getIndividualStatsByCategoryIds(categoryIds) {
  const ids = Array.isArray(categoryIds) ? categoryIds : [categoryIds]
  const sortedIds = [...ids].sort()

  const rows = await cached('getIndividualStatsByCategoryIds', [sortedIds], () =>
    runQuery(
      supabase
        .from('IndividualStats')
        .select(STATS_SELECT)
        .in('category_id', ids)
    )
  )

  return (rows || []).filter(row => !isScrimmage(row.match?.type) && row.player?.active !== false)
}

// Un jugador desactivado desaparece de las estadísticas por completo (como
// si no existiera) — solo el Gestor de Equipos / Mi Equipo pueden verlo,
// para poder reactivarlo si hace falta.
export async function getIndividualStatsByMatchId(matchId) {
  const rows = await cached('getIndividualStatsByMatchId', [matchId], () =>
    runQuery(
      supabase
        .from('IndividualStats')
        .select(STATS_SELECT)
        .eq('match_id', matchId)
    )
  )

  return (rows || []).filter(row => row.player?.active !== false)
}

// `entries`: [{ matchId, playerId, teamId, touchdown, touchdown_pass, sacks, interceptions }]
// IndividualStats stores one row per player per match, so season/category totals are
// simply the sum across every match row for that player (see classifyTopPlayersByStats).
// Each entry is a DELTA added on top of that player's existing row for THIS match, so
// re-opening and re-saving the stats panel for the same match keeps accumulating correctly.
export async function saveIndividualStatsForMatch(categoryId, entries) {
  const withChanges = entries.filter(entry =>
    ALL_STAT_KEYS.some(field => entry[field])
  )
  // Mejoras · C1 — las columnas propias (custom_*) solo se escriben si traen
  // algo, para no fallar en una base que aún no corrió el script de C1.
  const fieldsFor = (entry, existing = {}) => [
    ...STAT_KEYS,
    ...ALL_STAT_KEYS.filter(k => !STAT_KEYS.includes(k) && (entry[k] || existing[k]))
  ]

  if (!withChanges.length) return []

  const matchIds = [...new Set(withChanges.map(entry => entry.matchId))]
  const playerIds = [...new Set(withChanges.map(entry => entry.playerId))]

  const existingRows = await runQuery(
    supabase
      .from('IndividualStats')
      .select('*')
      .eq('category_id', categoryId)
      .in('match_id', matchIds)
      .in('player_id', playerIds)
  )

  const existingByKey = {}
  existingRows.forEach(row => { existingByKey[`${row.match_id}_${row.player_id}`] = row })

  const updates = []
  const inserts = []

  withChanges.forEach(entry => {
    const existing = existingByKey[`${entry.matchId}_${entry.playerId}`]

    if (existing) {
      const fields = {}
      fieldsFor(entry, existing).forEach(field => {
        fields[field] = (existing[field] || 0) + (entry[field] || 0)
      })
      updates.push({ id: existing.id, fields })
    } else {
      const row = {
        player_id: entry.playerId,
        team_id: entry.teamId,
        category_id: categoryId,
        match_id: entry.matchId
      }
      fieldsFor(entry).forEach(field => { row[field] = entry[field] || 0 })
      inserts.push(row)
    }
  })

  const operations = updates.map(({ id, fields }) =>
    runQuery(supabase.from('IndividualStats').update(fields).eq('id', id).select())
  )

  if (inserts.length) {
    operations.push(
      runQuery(supabase.from('IndividualStats').insert(inserts).select())
    )
  }

  const results = await Promise.all(operations)

  const wroteNothing = results.some(rows => rows.length === 0)
  if (wroteNothing) {
    throw new Error('No se pudieron guardar las estadísticas (permiso denegado)')
  }

  invalidate('getIndividualStatsByCategory')
  invalidate('getIndividualStatsByCategoryIds')
  invalidate('getIndividualStatsByMatchId')

  return results
}

// Mejoras · B11 — Deshacer un guardado: resta lo que se sumó (mismo formato
// de entradas que saveIndividualStatsForMatch) y borra los renglones que
// quedan en cero, para no dejar jugadores "con estadísticas vacías".
export async function revertIndividualStatsForMatch(categoryId, entries) {
  const negated = entries.map(entry => {
    const out = { ...entry }
    ALL_STAT_KEYS.forEach(k => { if (entry[k]) out[k] = -entry[k] })
    return out
  })
  await saveIndividualStatsForMatch(categoryId, negated)

  const matchIds = [...new Set(entries.map(e => e.matchId))]
  const playerIds = [...new Set(entries.map(e => e.playerId))]
  if (!matchIds.length) return
  const rows = await runQuery(
    supabase
      .from('IndividualStats')
      .select('*')
      .eq('category_id', categoryId)
      .in('match_id', matchIds)
      .in('player_id', playerIds)
  )
  const empty = rows.filter(row => ALL_STAT_KEYS.every(k => !row[k])).map(row => row.id)
  if (empty.length) {
    await runQuery(supabase.from('IndividualStats').delete().in('id', empty))
  }
  invalidate('getIndividualStatsByCategory')
  invalidate('getIndividualStatsByCategoryIds')
  invalidate('getIndividualStatsByMatchId')
}

// Permite a Admin/SuperAdmin corregir o "eliminar" (poniendo amount en 0)
// una estadística individual después de guardada, sobreescribiendo el valor
// exacto en vez de sumar un delta como hace saveIndividualStatsForMatch.
export async function updateIndividualStatField(rowId, statKey, amount) {
  const result = await runQuery(
    supabase.from('IndividualStats').update({ [statKey]: amount }).eq('id', rowId).select().single(),
    'No se pudo actualizar la estadística'
  )

  invalidate('getIndividualStatsByCategory')
  invalidate('getIndividualStatsByCategoryIds')
  invalidate('getIndividualStatsByMatchId')

  return result
}

// Modo cancha unificado: suma/resta al instante una estadística de un jugador
// en un partido (función bump_stat en la base de datos). Devuelve el renglón
// actualizado { id, player_id, team_id, touchdown, touchdown_pass, sacks, interceptions }.
export async function bumpStat(matchId, playerId, statKey, delta = 1) {
  const { data, error } = await supabase.rpc('bump_stat', {
    p_match: Number(matchId),
    p_player: Number(playerId),
    p_stat: statKey,
    p_delta: delta
  })
  if (error) {
    const messages = {
      '42501': 'No tienes permiso para capturar este partido',
      P0001: 'El partido ya terminó',
      P0002: 'No hay nada que restar'
    }
    throw new Error(messages[error.code] || error.message || 'No se pudo guardar la estadística')
  }

  invalidate('getIndividualStatsByCategory')
  invalidate('getIndividualStatsByCategoryIds')
  invalidate('getIndividualStatsByMatchId')

  return Array.isArray(data) ? data[0] : data
}
