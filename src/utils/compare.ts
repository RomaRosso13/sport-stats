/**
 * Mejoras · A7 — Comparador de equipos y jugadores.
 * Lógica pura: arma los renglones "A contra B" con quién va mejor en cada uno.
 */
import { calculateTable } from './calculateTable'
import { classifyTopPlayersByStats } from './classifyTopPlayersByStats'
import { countsForStandings, isScrimmage } from './matchStages'

type Id = number | string
const same = (x: Id | null | undefined, y: Id | null | undefined) => x != null && y != null && String(x) === String(y)

export type Better = 'high' | 'low'
export type Metric = {
  key: string
  label: string
  a: number
  b: number
  /** Texto a mostrar (si no, el número). */
  aText?: string
  bText?: string
  /** Texto chico debajo (ej. "1.5 por partido"). */
  aNote?: string
  bNote?: string
  better: Better
}
export type Edge = 'a' | 'b' | null

/** Quién gana el renglón (null = empate o sin datos). */
export function edgeOf(m: Pick<Metric, 'a' | 'b' | 'better'>): Edge {
  if (!Number.isFinite(m.a) || !Number.isFinite(m.b) || m.a === m.b) return null
  const aBetter = m.better === 'high' ? m.a > m.b : m.a < m.b
  return aBetter ? 'a' : 'b'
}

/**
 * Ancho de cada barra (0–1). Si más es mejor, relativo al mayor; si menos es
 * mejor (lugar, puntos recibidos), relativo al menor: el mejor llena la barra.
 */
export function barShare(m: Pick<Metric, 'a' | 'b'> & { better?: Better }): [number, number] {
  const a = Math.abs(m.a) || 0
  const b = Math.abs(m.b) || 0
  if (m.better === 'low') {
    if (!a && !b) return [1, 1]
    if (!a || !b) return [a ? 0.15 : 1, b ? 0.15 : 1]
    const min = Math.min(a, b)
    return [min / a, min / b]
  }
  const max = Math.max(a, b)
  if (!max) return [0, 0]
  return [a / max, b / max]
}

/** Cuántos renglones gana cada uno. */
export function tally(metrics: Metric[]) {
  let a = 0
  let b = 0
  metrics.forEach(m => {
    const e = edgeOf(m)
    if (e === 'a') a++
    else if (e === 'b') b++
  })
  return { a, b }
}

const round1 = (n: number) => Math.round(n * 10) / 10
const fmt1 = (n: number) => round1(n).toLocaleString('es-MX', { maximumFractionDigits: 1 })
const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

type MatchLike = {
  id: Id
  status?: string | null
  type?: string | null
  date?: string | null
  hour?: string | null
  local_team: { id: Id; name?: string }
  visit_team: { id: Id; name?: string }
  local_points?: number | null
  visit_points?: number | null
}
type TeamLike = { id: Id; name: string; division_id?: Id | null; [k: string]: unknown }
type StatRowLike = { team_id?: Id | null; team?: { id?: Id } | null; player?: { id?: Id } | null; player_id?: Id | null; [k: string]: unknown }

export type FormResult = 'G' | 'P' | 'E'

const when = (m: MatchLike) => `${m.date || ''} ${m.hour || ''}`

/** Últimos `n` resultados (más reciente al final), sin scrimmages. */
export function recentForm(teamId: Id, matches: MatchLike[], n = 5): FormResult[] {
  return matches
    .filter(m => m.status === 'Terminado' && !isScrimmage(m.type) && (same(m.local_team?.id, teamId) || same(m.visit_team?.id, teamId)))
    .sort((x, y) => when(x).localeCompare(when(y)))
    .slice(-n)
    .map(m => {
      const isLocal = same(m.local_team.id, teamId)
      const own = Number(isLocal ? m.local_points : m.visit_points) || 0
      const rival = Number(isLocal ? m.visit_points : m.local_points) || 0
      return own > rival ? 'G' : own < rival ? 'P' : 'E'
    })
}

/** Partidos entre los dos (terminados y por jugar) y el balance. */
export function headToHead<M extends MatchLike>(aId: Id, bId: Id, matches: M[]) {
  const between = matches
    .filter(m => !isScrimmage(m.type))
    .filter(m => (same(m.local_team?.id, aId) && same(m.visit_team?.id, bId)) || (same(m.local_team?.id, bId) && same(m.visit_team?.id, aId)))
    .sort((x, y) => when(x).localeCompare(when(y)))
  const played = between.filter(m => m.status === 'Terminado')
  let aWins = 0
  let bWins = 0
  let draws = 0
  let aPoints = 0
  let bPoints = 0
  played.forEach(m => {
    const aLocal = same(m.local_team.id, aId)
    const ap = Number(aLocal ? m.local_points : m.visit_points) || 0
    const bp = Number(aLocal ? m.visit_points : m.local_points) || 0
    aPoints += ap
    bPoints += bp
    if (ap > bp) aWins++
    else if (bp > ap) bWins++
    else draws++
  })
  const next = between.find(m => m.status === 'Pendiente') || null
  return { played, next, aWins, bWins, draws, aPoints, bPoints }
}

/** Suma de cada estadística de las filas de IndividualStats de un equipo. */
function teamStatTotals(teamId: Id, rows: StatRowLike[], keys: string[]) {
  const totals: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]))
  rows.forEach(r => {
    if (!same(r.team?.id ?? r.team_id, teamId)) return
    keys.forEach(k => { totals[k] += Number(r[k]) || 0 })
  })
  return totals
}

/**
 * Renglones para comparar dos equipos de la misma categoría. La tabla y los
 * promedios son de temporada regular (igual que la página de Tabla); las
 * estadísticas individuales incluyen playoffs (igual que los perfiles).
 */
export function compareTeams({ aId, bId, teams, matches, statRows, statKeys, statLabels, tiebreakerConfig }: {
  aId: Id
  bId: Id
  teams: TeamLike[]
  matches: MatchLike[]
  statRows: StatRowLike[]
  statKeys: string[]
  statLabels: Record<string, string>
  tiebreakerConfig?: unknown
}) {
  const table = calculateTable(matches.filter(m => countsForStandings(m.type)), teams, tiebreakerConfig)
  const rowOf = (id: Id) => table.find(r => same(r.id, id))
  // Lugar dentro de su propio grupo (división), como en la Tabla.
  const placeOf = (id: Id) => {
    const row = rowOf(id)
    if (!row) return null
    const group = table.filter(r => (r.division_id ?? null) === (row.division_id ?? null))
    return group.findIndex(r => same(r.id, id)) + 1
  }

  const ra = rowOf(aId)
  const rb = rowOf(bId)
  const metrics: Metric[] = []
  if (!ra || !rb) return { metrics, tableA: ra || null, tableB: rb || null }

  const pa = placeOf(aId)
  const pb = placeOf(bId)
  if (pa && pb && (ra.pj > 0 || rb.pj > 0)) {
    metrics.push({ key: 'place', label: 'Lugar en la tabla', a: pa, b: pb, aText: `${pa}º`, bText: `${pb}º`, better: 'low' })
  }

  const record = (r: typeof ra) => (r.e > 0 ? `${r.g}–${r.p}–${r.e}` : `${r.g}–${r.p}`)
  const pct = (r: typeof ra) => (r.pj > 0 ? (r.g + r.e / 2) / r.pj : 0)
  metrics.push({
    key: 'record', label: 'Récord', a: pct(ra), b: pct(rb),
    aText: record(ra), bText: record(rb),
    aNote: ra.pj ? `${Math.round(pct(ra) * 100)}% de victorias` : 'Sin partidos',
    bNote: rb.pj ? `${Math.round(pct(rb) * 100)}% de victorias` : 'Sin partidos',
    better: 'high'
  })

  const perGame = (n: number, r: typeof ra) => (r.pj > 0 ? n / r.pj : 0)
  if (ra.pj > 0 && rb.pj > 0) {
    const fa = perGame(ra.pf, ra)
    const fb = perGame(rb.pf, rb)
    metrics.push({ key: 'for', label: 'Puntos anotados por partido', a: round1(fa), b: round1(fb), aText: fmt1(fa), bText: fmt1(fb), aNote: `${ra.pf} en total`, bNote: `${rb.pf} en total`, better: 'high' })
    const ca = perGame(ra.pc, ra)
    const cb = perGame(rb.pc, rb)
    metrics.push({ key: 'against', label: 'Puntos recibidos por partido', a: round1(ca), b: round1(cb), aText: fmt1(ca), bText: fmt1(cb), aNote: `${ra.pc} en total`, bNote: `${rb.pc} en total`, better: 'low' })
    metrics.push({ key: 'diff', label: 'Diferencia de puntos', a: ra.difference, b: rb.difference, aText: signed(ra.difference), bText: signed(rb.difference), better: 'high' })
  }

  const ta = teamStatTotals(aId, statRows, statKeys)
  const tb = teamStatTotals(bId, statRows, statKeys)
  statKeys.forEach(k => {
    if (!ta[k] && !tb[k]) return
    metrics.push({ key: `stat:${k}`, label: statLabels[k] || k, a: ta[k], b: tb[k], better: 'high' })
  })

  return { metrics, tableA: ra, tableB: rb }
}

/**
 * Renglones para comparar dos jugadores: total de cada estadística (con su
 * lugar en la categoría y promedio por partido asistido) y asistencia.
 */
export function comparePlayers({ aId, bId, statRows, statKeys, statLabels, attendance }: {
  aId: Id
  bId: Id
  statRows: StatRowLike[]
  statKeys: string[]
  statLabels: Record<string, string>
  /** Asistencia de cada jugador: presentes y marcados. */
  attendance?: { a?: { present: number; total: number } | null; b?: { present: number; total: number } | null }
}) {
  const boards = classifyTopPlayersByStats(statRows, statKeys, Infinity) as Record<string, { id: Id; [k: string]: unknown }[]>
  const info = (id: Id, key: string) => {
    const list = boards[key] || []
    const i = list.findIndex(r => same(r.id, id))
    return { value: i >= 0 ? Number(list[i][key]) || 0 : 0, rank: i >= 0 ? i + 1 : null, of: list.length }
  }
  const games = (id: Id, side: 'a' | 'b') => {
    const att = attendance?.[side]
    if (att && att.present > 0) return att.present
    // Sin asistencia: partidos en los que tiene estadísticas.
    return new Set(statRows.filter(r => same(r.player?.id ?? r.player_id, id)).map(r => String((r as { match_id?: Id }).match_id))).size
  }
  const ga = games(aId, 'a')
  const gb = games(bId, 'b')
  const per = (v: number, g: number) => (g > 0 ? `${fmt1(v / g)} por partido` : undefined)

  const metrics: Metric[] = []
  let sumA = 0
  let sumB = 0
  statKeys.forEach(k => {
    const ia = info(aId, k)
    const ib = info(bId, k)
    sumA += ia.value
    sumB += ib.value
    const rank = (x: typeof ia) => (x.rank ? `#${x.rank} de ${x.of}` : undefined)
    metrics.push({
      key: `stat:${k}`, label: statLabels[k] || k, a: ia.value, b: ib.value,
      aNote: [rank(ia), ia.value ? per(ia.value, ga) : undefined].filter(Boolean).join(' · ') || undefined,
      bNote: [rank(ib), ib.value ? per(ib.value, gb) : undefined].filter(Boolean).join(' · ') || undefined,
      better: 'high'
    })
  })
  metrics.push({ key: 'total', label: 'Jugadas totales', a: sumA, b: sumB, aNote: per(sumA, ga), bNote: per(sumB, gb), better: 'high' })

  const aa = attendance?.a
  const ab = attendance?.b
  if (aa?.total && ab?.total) {
    const ra = aa.present / aa.total
    const rb = ab.present / ab.total
    metrics.push({
      key: 'attendance', label: 'Asistencia', a: ra, b: rb,
      aText: `${Math.round(ra * 100)}%`, bText: `${Math.round(rb * 100)}%`,
      aNote: `${aa.present} de ${aa.total}`, bNote: `${ab.present} de ${ab.total}`,
      better: 'high'
    })
  }

  return { metrics, gamesA: ga, gamesB: gb }
}
