/**
 * Mejoras · A8 — Historia: junta las fotos fijas (SeasonResult) de las
 * temporadas cerradas para el palmarés, el salón de la fama, los récords y
 * los historiales de equipos y jugadores.
 */
import type { PlayerTotals, SeasonRecords, StandingRow, TeamRef } from './seasonClose'

export type SeasonResult = {
  id: number | string
  season_id?: number | string | null
  circuit?: string | null
  season_name: string
  category_name: string
  category_key: string
  ended_on?: string | null
  created_at?: string | null
  champion?: TeamRef | null
  runner_up?: TeamRef | null
  champion_source?: string
  final_match?: { local: { name: string; points: number }; visit: { name: string; points: number }; date?: string | null } | null
  standings?: StandingRow[] | null
  players?: PlayerTotals[] | null
  records?: SeasonRecords | null
  team_count?: number
  match_count?: number
}

// Mejoras · C1 — incluye las estadísticas propias; cada pantalla muestra solo las que usa la liga.
export const STAT_FIELDS = ['touchdown', 'touchdown_pass', 'sacks', 'interceptions', 'custom_1', 'custom_2', 'custom_3', 'custom_4'] as const
export type StatField = typeof STAT_FIELDS[number]

/** Llave del circuito ('' = sin circuito). */
export const circuitOf = (r: Pick<SeasonResult, 'circuit'>) => (r.circuit || '').trim()

const recent = (a: SeasonResult, b: SeasonResult) =>
  String(b.ended_on || b.created_at || '').localeCompare(String(a.ended_on || a.created_at || ''))

/** Más reciente primero. */
export function sortRecent(results: SeasonResult[]) {
  return [...results].sort(recent)
}

/** Circuitos y categorías disponibles (para los selectores de la página). */
export function historyFilters(results: SeasonResult[]) {
  const circuits = [...new Set(results.map(circuitOf))].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
  const categoriesFor = (circuit: string) => {
    const map = new Map<string, string>()
    sortRecent(results.filter(r => circuitOf(r) === circuit)).forEach(r => {
      if (!map.has(r.category_key)) map.set(r.category_key, r.category_name)
    })
    return [...map.entries()].map(([key, name]) => ({ key, name }))
  }
  return { circuits, categoriesFor }
}

export function filterResults(results: SeasonResult[], circuit: string, categoryKey: string) {
  return sortRecent(results.filter(r => circuitOf(r) === circuit && r.category_key === categoryKey))
}

/** Llave del equipo en la historia: su linaje, o su nombre si no hay. */
const teamKey = (t: Pick<TeamRef, 'lineage_key' | 'name'> | null | undefined) =>
  t ? (t.lineage_key || `name:${(t.name || '').trim().toLowerCase()}`) : ''

export function titlesByTeam(results: SeasonResult[]) {
  const map = new Map<string, { key: string; team: TeamRef; count: number; seasons: string[] }>()
  sortRecent(results).forEach(r => {
    if (!r.champion) return
    const key = teamKey(r.champion)
    const entry = map.get(key) || { key, team: r.champion, count: 0, seasons: [] }
    entry.count++
    entry.seasons.push(r.season_name)
    map.set(key, entry)
  })
  return [...map.values()].sort((a, b) => b.count - a.count || a.team.name.localeCompare(b.team.name))
}

/** Cuántos títulos tenía el campeón de `result` hasta esa temporada (incluida). */
export function titleNumber(results: SeasonResult[], result: SeasonResult) {
  if (!result.champion) return 0
  const key = teamKey(result.champion)
  const upTo = sortRecent(results).reverse()
  let n = 0
  for (const r of upTo) {
    if (r.champion && teamKey(r.champion) === key) n++
    if (r.id === result.id) break
  }
  return n
}

export type CareerRow = {
  key: string
  name: string
  number?: number | string | null
  color?: string | null
  teams: string[]
  seasons: number
  totals: Record<StatField, number>
  games: number
}

/** Totales de carrera por jugador (llave de carrera; sin ella, nombre + equipo). */
export function careers(results: SeasonResult[]): CareerRow[] {
  const map = new Map<string, CareerRow>()
  sortRecent(results).reverse().forEach(r => {
    ;(r.players || []).forEach(p => {
      const key = p.career_key || `name:${p.name.trim().toLowerCase()}|${(p.team?.name || '').trim().toLowerCase()}`
      const row = map.get(key) || {
        key, name: p.name, number: p.number, color: p.team?.color, teams: [], seasons: 0,
        totals: Object.fromEntries(STAT_FIELDS.map(f => [f, 0])) as Record<StatField, number>, games: 0
      }
      // Lo más reciente manda en nombre, número y color.
      row.name = p.name
      row.number = p.number ?? row.number
      row.color = p.team?.color ?? row.color
      const teamName = p.team?.name
      if (teamName && row.teams[row.teams.length - 1] !== teamName) row.teams.push(teamName)
      row.seasons++
      STAT_FIELDS.forEach(f => { row.totals[f] += Number(p[f]) || 0 })
      row.games += p.games || 0
      map.set(key, row)
    })
  })
  return [...map.values()]
}

export function hallOfFame(results: SeasonResult[], stat: StatField, limit = 10) {
  return careers(results)
    .filter(c => c.totals[stat] > 0)
    .sort((a, b) => b.totals[stat] - a.totals[stat] || a.name.localeCompare(b.name))
    .slice(0, limit)
}

export type HistoryRecord = { key: string; label: string; who: string; value: string; detail: string }

export function allTimeRecords(results: SeasonResult[]): HistoryRecord[] {
  const out: HistoryRecord[] = []
  const pick = <T,>(get: (r: SeasonResult) => T | undefined | null, score: (x: T) => number) => {
    let best: { r: SeasonResult; x: T } | null = null
    results.forEach(r => {
      const x = get(r)
      if (x && (!best || score(x) > score(best.x))) best = { r, x }
    })
    return best as { r: SeasonResult; x: T } | null
  }

  const streak = pick(r => r.records?.longestStreak, x => x.length)
  if (streak) out.push({ key: 'streak', label: 'Racha más larga', who: streak.x.team, value: String(streak.x.length), detail: `victorias seguidas · ${streak.r.season_name}` })

  const season = pick(r => {
    const top = (r.standings || []).filter(s => s.pj > 0).sort((a, b) => b.g / b.pj - a.g / a.pj || b.g - a.g)[0]
    return top ? { ...top, pct: top.g / top.pj } : null
  }, x => x.pct * 1000 + x.g)
  if (season) {
    const s = season.x
    out.push({
      key: 'season', label: 'Mejor temporada', who: s.name,
      value: s.e ? `${s.g}–${s.p}–${s.e}` : `${s.g}–${s.p}`,
      detail: `${s.p === 0 && s.e === 0 ? 'invictos · ' : ''}${season.r.season_name}`
    })
  }

  const top = pick(r => r.records?.topGame, x => x.total)
  if (top) out.push({ key: 'points', label: 'Más puntos en un partido', who: `${top.x.local} ${top.x.lp}–${top.x.vp} ${top.x.visit}`, value: String(top.x.total), detail: top.r.season_name })

  const win = pick(r => r.records?.biggestWin, x => x.margin)
  if (win) out.push({ key: 'margin', label: 'Mayor diferencia', who: `${win.x.winner} ${win.x.wp}–${win.x.lp} ${win.x.loser}`, value: `+${win.x.margin}`, detail: win.r.season_name })

  const td = pick(r => r.records?.bestPlayerGame, x => x.value)
  if (td) out.push({ key: 'td', label: 'Más TD en un partido', who: td.x.name, value: String(td.x.value), detail: [td.x.team, td.r.season_name].filter(Boolean).join(' · ') })

  return out
}

export function historySummary(results: SeasonResult[]) {
  const champions = new Set(results.filter(r => r.champion).map(r => teamKey(r.champion)))
  return {
    seasons: results.length,
    champions: champions.size,
    matches: results.reduce((s, r) => s + (r.match_count || 0), 0)
  }
}

/** Historial de un equipo (por su linaje) en todas las temporadas cerradas. */
export function teamHistory(results: SeasonResult[], lineageKey: string | null | undefined, teamName?: string) {
  if (!lineageKey && !teamName) return []
  const match = (s: StandingRow) => (lineageKey ? s.lineage_key === lineageKey : s.name.trim().toLowerCase() === (teamName || '').trim().toLowerCase())
  return sortRecent(results).flatMap(r => {
    const row = (r.standings || []).find(match)
    if (!row) return []
    return [{
      resultId: r.id,
      season: r.season_name,
      category: r.category_name,
      circuit: circuitOf(r),
      record: row.e ? `${row.g}–${row.p}–${row.e}` : `${row.g}–${row.p}`,
      place: row.place,
      finish: row.finish,
      pct: row.pj ? (row.g + row.e / 2) / row.pj : 0,
      champion: !!r.champion && (lineageKey ? r.champion.lineage_key === lineageKey : r.champion.name === row.name)
    }]
  })
}

/** Carrera de un jugador: una línea por temporada, totales y su lugar histórico. */
export function playerCareer(results: SeasonResult[], careerKey: string | null | undefined) {
  if (!careerKey) return null
  const rows = sortRecent(results).flatMap(r => {
    const p = (r.players || []).find(x => x.career_key === careerKey)
    return p ? [{ resultId: r.id, season: r.season_name, category: r.category_name, categoryKey: r.category_key, team: p.team?.name || '', color: p.team?.color, ...Object.fromEntries(STAT_FIELDS.map(f => [f, Number(p[f]) || 0])) as Record<StatField, number> }] : []
  })
  if (!rows.length) return null
  const totals = Object.fromEntries(STAT_FIELDS.map(f => [f, rows.reduce((s, r) => s + r[f], 0)])) as Record<StatField, number>
  // Lugar histórico dentro de las mismas categorías en que jugó.
  const keys = new Set(rows.map(r => r.categoryKey))
  const pool = careers(results.filter(r => keys.has(r.category_key)))
  const ranks = Object.fromEntries(STAT_FIELDS.map(f => {
    if (!totals[f]) return [f, null]
    const better = pool.filter(c => c.totals[f] > totals[f]).length
    return [f, better + 1]
  })) as Record<StatField, number | null>
  const titles = results.filter(r => r.champion && (r.players || []).some(p => p.career_key === careerKey && p.team?.lineage_key && p.team.lineage_key === r.champion?.lineage_key)).length
  return { rows, totals, ranks, titles, seasons: rows.length }
}
