import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { cached, invalidate } from '../utils/queryCache'
import { STAT_KEYS, STAT_LABEL_COLUMNS } from '../constants/statFields'

export async function getLeagueBySlug(slug) {
  return cached('getLeagueBySlug', [slug], () =>
    runQuery(
      supabase.from('League').select('*').eq('slug', slug).eq('active', true).single()
    ),
    5 * 60_000
  )
}

export async function getActiveLeagues() {
  return cached('getActiveLeagues', [], () =>
    runQuery(
      supabase
        .from('League')
        .select('id, name, slug, image_url, primary_color')
        .eq('active', true)
        .neq('slug', 'demo')
        .order('name')
    ),
    5 * 60_000
  )
}

export async function updateLeague(leagueId, { name, imageUrl, primaryColor }) {
  const result = await runQuery(
    supabase
      .from('League')
      .update({
        name,
        image_url: imageUrl || null,
        primary_color: primaryColor || null
      })
      .eq('id', leagueId)
      .select()
      .single(),
    'No se pudo guardar la configuración de la liga'
  )

  invalidate('getLeagueBySlug')
  return result
}

// Mejoras · B1.1 — Configuración → Identidad: nombre, logo, color y el
// resto de la identidad (League.theme, ver utils/leagueTheme.ts).
export async function updateLeagueIdentity(leagueId, { name, imageUrl, primaryColor, theme }) {
  const result = await runQuery(
    supabase
      .from('League')
      .update({
        name,
        image_url: imageUrl || null,
        primary_color: primaryColor || null,
        theme
      })
      .eq('id', leagueId)
      .select()
      .single(),
    'No se pudo guardar la identidad de la liga'
  )

  invalidate('getLeagueBySlug')
  invalidate('getActiveLeagues')
  return result
}

// Solo SuperAdmin puede llamar a esto (ver ConfigManager.tsx) — la fecha
// hasta la que la liga tiene vigente su membresía. Por ahora es informativa;
// el bloqueo de acceso cuando ya pasó se implementa en otro momento.
export async function updateLeagueMembershipDate(leagueId, date) {
  const result = await runQuery(
    supabase.from('League').update({ membership_valid_until: date || null }).eq('id', leagueId).select().single(),
    'No se pudo guardar la fecha de membresía'
  )

  invalidate('getLeagueBySlug')
  return result
}

// `config`: arreglo ordenado de { key, enabled } — el orden en el arreglo ES
// la prioridad del criterio (el primero que desempate gana); los criterios
// con enabled:false se ignoran por completo en calculateTable.
export async function updateLeagueTiebreakerConfig(leagueId, config) {
  const result = await runQuery(
    supabase.from('League').update({ tiebreaker_config: config }).eq('id', leagueId).select().single(),
    'No se pudo guardar el orden de criterios de desempate'
  )

  invalidate('getLeagueBySlug')
  return result
}

// `config`: arreglo ordenado de { key, enabled } — el orden ES la prioridad
// de los módulos en el Inicio; Home.tsx acomoda automáticamente cuáles van
// de franja completa, cuáles de bloque principal y cuáles de barra lateral
// (ver constants/homeModules.js). Si la liga nunca guarda nada aquí,
// home_modules_config queda null y Home.tsx usa su layout de siempre.
export async function updateLeagueHomeModulesConfig(leagueId, config) {
  const result = await runQuery(
    supabase.from('League').update({ home_modules_config: config }).eq('id', leagueId).select().single(),
    'No se pudo guardar los módulos del Inicio'
  )

  invalidate('getLeagueBySlug')
  return result
}

export async function updateLeagueStatLabels(leagueId, labels) {
  const payload = {}
  STAT_KEYS.forEach(key => {
    payload[STAT_LABEL_COLUMNS[key]] = labels[key]?.trim() || null
  })

  const result = await runQuery(
    supabase.from('League').update(payload).eq('id', leagueId).select().single(),
    'No se pudo guardar los nombres de las estadísticas'
  )

  invalidate('getLeagueBySlug')
  return result
}

// Mejoras · C1 — estadísticas encendidas/apagadas y propias de la liga.
export async function updateLeagueStatsConfig(leagueId, statsConfig) {
  const result = await runQuery(
    supabase.from('League').update({ stats_config: statsConfig }).eq('id', leagueId).select().single(),
    'No se pudo guardar la configuración de estadísticas'
  )
  invalidate('getLeagueBySlug')
  return result
}
