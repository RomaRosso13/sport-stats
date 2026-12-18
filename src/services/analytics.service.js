import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'

// Mejoras · E3 — Lectura de la analítica (Admin de la liga o SuperAdmin).
// Las funciones del servidor revisan el permiso.

const tz = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Mexico_City' } catch { return 'America/Mexico_City' }
}

const rpc = (fn, args, msg) => runQuery(supabase.rpc(fn, args), msg)

export function getLeagueAnalytics(leagueId, from, to) {
  return rpc('analytics_league_summary', { p_league: Number(leagueId), p_from: from.toISOString(), p_to: to.toISOString(), p_tz: tz() }, 'No se pudo cargar la analítica')
}

export function getLiveDayAnalytics(leagueId, day) {
  return rpc('analytics_live_day', { p_league: Number(leagueId), p_day: day, p_tz: tz() }, 'No se pudo cargar el día de jornada')
}

export function getFeatureAnalytics(leagueId, from, to) {
  return rpc('analytics_features', { p_league: Number(leagueId), p_from: from.toISOString(), p_to: to.toISOString() }, 'No se pudo cargar el uso de funciones')
}

export function getPlatformAnalytics(from, to) {
  return rpc('analytics_platform', { p_from: from.toISOString(), p_to: to.toISOString() }, 'No se pudo cargar la analítica de la plataforma')
}
