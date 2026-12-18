/**
 * Mejoras · A8 — Cerrar temporada.
 * Arma la "foto fija" de una categoría: tabla final, campeón (automático,
 * corregible por el admin), totales de jugadores y récords de la temporada.
 */
import { calculateTable } from './calculateTable'
import { countsForStandings, isScrimmage, PLAYOFF_STAGES } from './matchStages'
import { normalizeText } from './searchIndex'

type Id = number | string
const same = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b)

export type TeamRef = { lineage_key?: string | null; team_id: Id | null; name: string; color?: string | null; logo_url?: string | null }
export type StandingRow = TeamRef & {
  division?: string | null
  place: number
  pj: number; g: number; p: number; e: number; pf: number; pc: number
  finish: string
}
export type PlayerTotals = {
  career_key?: string | null
  player_id: Id
  name: string
  number?: number | string | null
  team: TeamRef
  touchdown: number; touchdown_pass: number; sacks: number; interceptions: number
  /** Mejoras · C1 — estadísticas propias de la liga (solo si hay). */
  custom_1?: number; custom_2?: number; custom_3?: number; custom_4?: number
  games: number
}
export type SeasonRecords = {
  topGame?: { total: number; local: string; visit: string; lp: number; vp: number; date?: string | null }
  biggestWin?: { margin: number; winner: string; loser: string; wp: number; lp: number; date?: string | null }
  bestPlayerGame?: { name: string; career_key?: string | null; team: string; value: number; date?: string | null }
  longestStreak?: { team: string; lineage_key?: string | null; length: number }
}
export type ChampionSource = 'final' | 'tabla' | 'manual'
export type CategoryResult = {
  category_id: Id
  category_name: string
  category_key: string
  ended_on: string | null
  champion: TeamRef | null
  runner_up: TeamRef | null
  champion_source: ChampionSource
  /** Hubo varias finales (p. ej. brackets por cruce): el admin debe revisar. */
  needs_review: boolean
  final_match: { local: { name: string; points: number }; visit: { name: string; points: number }; date?: string | null } | null
  standings: StandingRow[]
  players: PlayerTotals[]
  records: SeasonRecords
  team_count: number
  match_count: number
}

type TeamLike = { id: Id; name: string; primary_color?: string | null; logo_url?: string | null; division_id?: Id | null; lineage_key?: string | null; active?: boolean | null }
type MatchLike = {
  id: Id; status?: string | null; type?: string | null; date?: string | null; hour?: string | null
  local_team: { id: Id; name?: string }; visit_team: { id: Id; name?: string }
  local_points?: number | null; visit_points?: number | null
}
type StatRow = {
  match_id?: Id | null
  player?: { id: Id; name: string; number?: number | string | null; career_key?: string | null } | null
  team?: { id: Id } | null
  team_id?: Id | null
  touchdown?: number | null; touchdown_pass?: number | null; sacks?: number | null; interceptions?: number | null
  custom_1?: number | null; custom_2?: number | null; custom_3?: number | null; custom_4?: number | null
}

export const categoryKey = (name: string | null | undefined) => normalizeText(name)

const when = (m: MatchLike) => `${m.date || ''} ${m.hour || ''}`
const pts = (n: unknown) => Number(n) || 0
const STAGE_RANK: Record<string, number> = Object.fromEntries(PLAYOFF_STAGES.map((s, i) => [s, i + 1]))

export function teamRef(team: TeamLike | undefined | null, fallbackName = ''): TeamRef | null {
  if (!team) return fallbackName ? { team_id: null, name: fallbackName } : null
  return { lineage_key: team.lineage_key ?? null, team_id: team.id, name: team.name, color: team.primary_color ?? null, logo_url: team.logo_url ?? null }
}

export function buildCategoryResult({ category, teams, matches, statRows, divisions = [], tiebreakerConfig }: {
  category: { id: Id; type: string }
  teams: TeamLike[]
  matches: MatchLike[]
  statRows: StatRow[]
  divisions?: { id: Id; name: string }[]
  tiebreakerConfig?: unknown
}): CategoryResult {
  const teamById = new Map(teams.map(t => [String(t.id), t]))
  const finished = matches.filter(m => m.status === 'Terminado' && !isScrimmage(m.type))
  const regular = finished.filter(m => countsForStandings(m.type))
  const playoffs = finished.filter(m => STAGE_RANK[m.type || ''])

  // ---- Tabla final (temporada regular), lugar dentro de cada división ----
  const table = calculateTable(regular, teams, tiebreakerConfig) as Array<{ id: Id; division_id?: Id | null; pj: number; g: number; p: number; e: number; pf: number; pc: number }>
  const placeInGroup = new Map<string, number>()
  const seen = new Map<string, number>()
  table.forEach(row => {
    const group = String(row.division_id ?? '')
    const n = (seen.get(group) || 0) + 1
    seen.set(group, n)
    placeInGroup.set(String(row.id), n)
  })

  // ---- Hasta dónde llegó cada equipo en playoffs ----
  const deepest = new Map<string, number>()
  playoffs.forEach(m => {
    const rank = STAGE_RANK[m.type || '']
    ;[m.local_team.id, m.visit_team.id].forEach(id => {
      if ((deepest.get(String(id)) || 0) < rank) deepest.set(String(id), rank)
    })
  })

  // ---- Campeón ----
  const finals = playoffs.filter(m => m.type === 'Final').sort((a, b) => when(b).localeCompare(when(a)))
  let champion: TeamRef | null = null
  let runnerUp: TeamRef | null = null
  let source: ChampionSource = 'tabla'
  let finalMatch: CategoryResult['final_match'] = null
  const decided = finals.find(m => pts(m.local_points) !== pts(m.visit_points))
  if (decided) {
    const localWon = pts(decided.local_points) > pts(decided.visit_points)
    const w = localWon ? decided.local_team : decided.visit_team
    const l = localWon ? decided.visit_team : decided.local_team
    champion = teamRef(teamById.get(String(w.id)), w.name)
    runnerUp = teamRef(teamById.get(String(l.id)), l.name)
    source = 'final'
    finalMatch = {
      local: { name: decided.local_team.name || teamById.get(String(decided.local_team.id))?.name || '', points: pts(decided.local_points) },
      visit: { name: decided.visit_team.name || teamById.get(String(decided.visit_team.id))?.name || '', points: pts(decided.visit_points) },
      date: decided.date ?? null
    }
  } else {
    const played = table.filter(r => r.pj > 0)
    if (played[0]) champion = teamRef(teamById.get(String(played[0].id)))
    if (played[1]) runnerUp = teamRef(teamById.get(String(played[1].id)))
  }

  const finishOf = (id: Id, place: number) => {
    if (champion && same(champion.team_id, id)) return 'Campeón'
    if (runnerUp && same(runnerUp.team_id, id) && source === 'final') return 'Subcampeón'
    const d = deepest.get(String(id))
    if (d) return PLAYOFF_STAGES[d - 1] === 'Final' ? 'Final' : PLAYOFF_STAGES[d - 1]
    return `${place}º`
  }
  const divisionName = (id: Id | null | undefined) => divisions.find(d => same(d.id, id))?.name ?? null

  const standings: StandingRow[] = table
    .filter(row => teamById.has(String(row.id)) || row.pj > 0)
    .map(row => {
      const team = teamById.get(String(row.id))
      const place = placeInGroup.get(String(row.id)) || 0
      return {
        ...(teamRef(team, String(row.id)) as TeamRef),
        division: divisionName(row.division_id),
        place,
        pj: row.pj, g: row.g, p: row.p, e: row.e, pf: row.pf, pc: row.pc,
        finish: finishOf(row.id, place)
      }
    })

  // ---- Totales de jugadores ----
  const byPlayer = new Map<string, PlayerTotals & { _matches: Set<string> }>()
  let bestPlayerGame: SeasonRecords['bestPlayerGame']
  const matchById = new Map(matches.map(m => [String(m.id), m]))
  statRows.forEach(r => {
    const p = r.player
    if (!p) return
    const teamId = r.team?.id ?? r.team_id
    const team = teamById.get(String(teamId))
    let acc = byPlayer.get(String(p.id))
    if (!acc) {
      acc = {
        career_key: p.career_key ?? null, player_id: p.id, name: p.name, number: p.number ?? null,
        team: teamRef(team) || { team_id: teamId ?? null, name: '' },
        touchdown: 0, touchdown_pass: 0, sacks: 0, interceptions: 0, games: 0, _matches: new Set()
      }
      byPlayer.set(String(p.id), acc)
    }
    acc.touchdown += pts(r.touchdown)
    acc.touchdown_pass += pts(r.touchdown_pass)
    acc.sacks += pts(r.sacks)
    acc.interceptions += pts(r.interceptions)
    for (const k of ['custom_1', 'custom_2', 'custom_3', 'custom_4'] as const) {
      if (pts(r[k])) acc[k] = (acc[k] || 0) + pts(r[k])
    }
    if (r.match_id != null) acc._matches.add(String(r.match_id))
    if (pts(r.touchdown) > (bestPlayerGame?.value || 0)) {
      bestPlayerGame = { name: p.name, career_key: p.career_key ?? null, team: team?.name || '', value: pts(r.touchdown), date: matchById.get(String(r.match_id))?.date ?? null }
    }
  })
  const players: PlayerTotals[] = [...byPlayer.values()]
    .map(({ _matches, ...rest }) => ({ ...rest, games: _matches.size }))
    .filter(p => p.touchdown || p.touchdown_pass || p.sacks || p.interceptions || p.custom_1 || p.custom_2 || p.custom_3 || p.custom_4)

  // ---- Récords de la temporada ----
  const records: SeasonRecords = {}
  const nameOf = (t: { id: Id; name?: string }) => t.name || teamById.get(String(t.id))?.name || ''
  finished.forEach(m => {
    const lp = pts(m.local_points)
    const vp = pts(m.visit_points)
    if (!records.topGame || lp + vp > records.topGame.total) {
      records.topGame = { total: lp + vp, local: nameOf(m.local_team), visit: nameOf(m.visit_team), lp, vp, date: m.date ?? null }
    }
    const margin = Math.abs(lp - vp)
    if (margin > 0 && (!records.biggestWin || margin > records.biggestWin.margin)) {
      const localWon = lp > vp
      records.biggestWin = {
        margin,
        winner: nameOf(localWon ? m.local_team : m.visit_team), loser: nameOf(localWon ? m.visit_team : m.local_team),
        wp: Math.max(lp, vp), lp: Math.min(lp, vp), date: m.date ?? null
      }
    }
  })
  if (bestPlayerGame) records.bestPlayerGame = bestPlayerGame
  // Racha de victorias seguidas dentro de la temporada (incluye playoffs).
  const ordered = [...finished].sort((a, b) => when(a).localeCompare(when(b)))
  teams.forEach(t => {
    let run = 0
    let best = 0
    ordered.forEach(m => {
      const isLocal = same(m.local_team.id, t.id)
      if (!isLocal && !same(m.visit_team.id, t.id)) return
      const own = isLocal ? pts(m.local_points) : pts(m.visit_points)
      const rival = isLocal ? pts(m.visit_points) : pts(m.local_points)
      run = own > rival ? run + 1 : 0
      best = Math.max(best, run)
    })
    if (best > 1 && (!records.longestStreak || best > records.longestStreak.length)) {
      records.longestStreak = { team: t.name, lineage_key: t.lineage_key ?? null, length: best }
    }
  })

  const lastDate = finished.map(m => m.date || '').filter(Boolean).sort().pop() || null

  return {
    category_id: category.id,
    category_name: category.type,
    category_key: categoryKey(category.type),
    ended_on: lastDate ? lastDate.slice(0, 10) : null,
    champion,
    runner_up: runnerUp,
    champion_source: source,
    needs_review: finals.length > 1,
    final_match: finalMatch,
    standings,
    players,
    records,
    team_count: teams.filter(t => t.active !== false).length,
    match_count: finished.length
  }
}

/** El admin cambia el campeón o subcampeón: se marca como manual y se ajusta "Terminó". */
export function withChampion(result: CategoryResult, championId: Id | null, runnerId: Id | null): CategoryResult {
  const pick = (id: Id | null) => {
    if (id == null || id === '') return null
    const row = result.standings.find(r => same(r.team_id, id))
    return row ? { lineage_key: row.lineage_key, team_id: row.team_id, name: row.name, color: row.color, logo_url: row.logo_url } : null
  }
  const champion = pick(championId)
  const runner = pick(runnerId)
  const changed = !same(champion?.team_id, result.champion?.team_id) || !same(runner?.team_id, result.runner_up?.team_id)
  const standings = result.standings.map(r => {
    let finish = r.finish
    if (finish === 'Campeón' || finish === 'Subcampeón') finish = r.place ? `${r.place}º` : ''
    if (champion && same(r.team_id, champion.team_id)) finish = 'Campeón'
    else if (runner && same(r.team_id, runner.team_id)) finish = 'Subcampeón'
    return { ...r, finish }
  })
  return {
    ...result,
    champion,
    runner_up: runner,
    champion_source: changed ? 'manual' : result.champion_source,
    standings
  }
}

/** Lo que se manda a la base (sin campos de ayuda de la pantalla). */
export function toPayload(result: CategoryResult) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { needs_review, ...rest } = result
  return rest
}

/** "Temporada 27 Sabatino" → "Temporada 28 Sabatino". */
export function nextSeasonName(name: string) {
  const m = name.match(/(\d+)(?!.*\d)/)
  if (!m || m.index == null) return `${name} (siguiente)`
  const n = Number(m[1])
  // Un año (2026) sube de 1 en 1 igual que un número de temporada.
  return name.slice(0, m.index) + String(n + 1) + name.slice(m.index + m[1].length)
}
