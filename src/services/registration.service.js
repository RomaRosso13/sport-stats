import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'

// Mejoras · B9 — Inscripción en línea. El capitán y los jugadores no tienen
// cuenta: todo pasa por funciones de la base de datos
// (2026-12-18_inscripcion.sql); las tablas no se leen directo.

async function call(fn, args, fallback = 'No se pudo completar') {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const missing = error.code === 'PGRST202' || /Could not find the function/i.test(error.message || '')
    const err = new Error(missing
      ? 'Falta correr el script 2026-12-18_inscripcion.sql en Supabase.'
      : (['22023', '23505', 'P0001', 'P0002'].includes(error.code) ? error.message : null) || (error.code === '42501' ? 'No tienes permiso para hacer esto' : fallback))
    err.code = error.code
    throw err
  }
  return data
}

// --- Capitán y jugadores (sin cuenta) -------------------------------------
export function getRegistrationInfo(leagueId) {
  return call('registration_info', { p_league: Number(leagueId) }, 'No se pudo abrir la inscripción')
}

/** → { id, token, join_code } */
export function createRegistration(leagueId, categoryId, data) {
  return call('registration_create', { p_league: Number(leagueId), p_category: Number(categoryId), p_data: data }, 'No se pudo crear la inscripción')
}

export function getRegistration(session) {
  return call('registration_get', { p_id: session.id, p_token: session.token }, 'No se pudo cargar tu inscripción')
}

export function updateRegistration(session, data) {
  return call('registration_update', { p_id: session.id, p_token: session.token, p_data: data }, 'No se pudieron guardar los cambios')
}

/** player.id presente = editar. */
export function saveRegistrationPlayer(session, player) {
  return call('registration_save_player', { p_id: session.id, p_token: session.token, p_player: player }, 'No se pudo guardar el jugador')
}

export function removeRegistrationPlayer(session, playerId) {
  return call('registration_remove_player', { p_id: session.id, p_token: session.token, p_player: playerId }, 'No se pudo quitar al jugador')
}

export function submitRegistration(session) {
  return call('registration_submit', { p_id: session.id, p_token: session.token }, 'No se pudo enviar la inscripción')
}

export function getJoinInfo(code) {
  return call('registration_join_info', { p_code: code }, 'No se pudo abrir el enlace del equipo')
}

export function joinRegistration(code, player) {
  return call('registration_join', { p_code: code, p_player: player }, 'No se pudo completar tu registro')
}

// --- Admin -----------------------------------------------------------------
export async function getRegistrations(seasonId) {
  return (await call('registration_admin_list', { p_season: Number(seasonId) }, 'No se pudieron cargar las inscripciones')) || []
}

/** status: 'pending' | 'changes' | 'waitlist' | 'rejected' */
export function setRegistrationStatus(id, status, message = null) {
  return call('registration_admin_set_status', { p_id: id, p_status: status, p_message: message }, 'No se pudo actualizar la inscripción')
}

export function setRegistrationPaid(id, paid) {
  return call('registration_admin_set_paid', { p_id: id, p_paid: paid }, 'No se pudo guardar el pago')
}

function invalidateTeams() {
  invalidate('getTeamsByCategoryId')
  invalidate('getTeamsByCategoryIds')
  invalidate('getTeamById')
  invalidate('getTeamsByIds')
  invalidate('getPlayersByTeamIds')
}

/** Crea el equipo y sus jugadores. */
export async function approveRegistration(id) {
  const result = await call('registration_approve', { p_id: id }, 'No se pudo aprobar la inscripción')
  invalidateTeams()
  return result
}

export async function undoApproveRegistration(id) {
  const result = await call('registration_undo_approve', { p_id: id }, 'No se pudo deshacer la aprobación')
  invalidateTeams()
  return result
}

export function deleteRegistration(id) {
  return call('registration_admin_delete', { p_id: id }, 'No se pudo borrar la inscripción')
}

export async function getSeasonRegistration(seasonId) {
  return runQuery(
    supabase.from('Season')
      .select('id, name, registration_open, registration_closes, registration_min_players, registration_max_players, registration_rules, registration_self_join, registration_fields')
      .eq('id', seasonId).maybeSingle(),
    'No se pudieron cargar los ajustes de inscripción'
  )
}

export async function updateSeasonRegistration(seasonId, settings) {
  const result = await runQuery(
    supabase.from('Season').update({
      registration_open: !!settings.open,
      registration_closes: settings.closes || null,
      registration_min_players: settings.minPlayers,
      registration_max_players: settings.maxPlayers,
      registration_rules: settings.rules?.trim() || null,
      registration_self_join: !!settings.selfJoin,
      registration_fields: settings.fields
    }).eq('id', seasonId).select().single(),
    'No se pudieron guardar los ajustes de inscripción'
  )
  invalidate('getActiveSeasonsByLeagueId')
  invalidate('getSeasonsByLeagueId')
  return result
}

export async function updateCategoryRegistration(categoryId, { enabled, slots }) {
  const result = await runQuery(
    supabase.from('Category').update({
      registration_enabled: !!enabled,
      registration_slots: slots == null || slots === '' ? null : Number(slots)
    }).eq('id', categoryId).select().single(),
    'No se pudieron guardar los lugares'
  )
  invalidate('getCategoriesBySeasonId')
  invalidate('getActiveCategoriesBySeasonId')
  invalidate('getCategoryById')
  return result
}
