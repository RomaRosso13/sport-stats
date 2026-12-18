// Mejoras · C3 — Ranking de poder.
//
// Puntaje 0–100 que combina:
//   45 % récord (ganados + empates/2 sobre jugados)
//   25 % diferencia de puntos por partido (normalizada contra la mayor de la categoría)
//   20 % fuerza de los rivales (récord promedio de a quienes enfrentó)
//   10 % forma (últimos 5 partidos)
// Solo cuenta partidos de temporada regular terminados. Las flechas comparan
// contra el ranking de antes de la última jornada jugada.

export const POWER_WEIGHTS = { record: 0.45, diff: 0.25, sos: 0.2, form: 0.1 }

type TeamLike = { id: number | string; name: string; primary_color?: string | null; logo_url?: string | null; active?: boolean | null; division_id?: number | string | null }
type MatchLike = {
  id: number | string
  status?: string | null
  date?: string | null
  hour?: string | null
  local_team_id?: number | string | null
  visit_team_id?: number | string | null
  local_team?: { id: number | string } | null
  visit_team?: { id: number | string } | null
  local_points?: number | null
  forfeit?: string | null
  visit_points?: number | null
}

export type PowerRow = {
  id: number | string
  team: TeamLike
  rank: number
  score: number
  pj: number
  g: number
  p: number
  e: number
  winPct: number
  diffPerGame: number
  sos: number
  form: ('G' | 'P' | 'E')[]
  /** Lugares que subió (+) o bajó (−) desde la jornada anterior; null = recién entra. */
  move: number | null
}

const idOf = (side: 'local' | 'visit', m: MatchLike) => String((side === 'local' ? m.local_team?.id ?? m.local_team_id : m.visit_team?.id ?? m.visit_team_id) ?? '')

const played = (m: MatchLike) => m.status === 'Terminado' && m.local_points != null && m.visit_points != null

const when = (m: MatchLike) => `${m.date || ''} ${m.hour || ''}`

function compute(matches: MatchLike[], teams: TeamLike[]) {
  const games = matches.filter(played).sort((a, b) => when(a).localeCompare(when(b)))
  type Acc = { pj: number; g: number; p: number; e: number; pf: number; pc: number; opps: string[]; results: ('G' | 'P' | 'E')[] }
  const acc = new Map<string, Acc>()
  const get = (id: string) => {
    let a = acc.get(id)
    if (!a) { a = { pj: 0, g: 0, p: 0, e: 0, pf: 0, pc: 0, opps: [], results: [] }; acc.set(id, a) }
    return a
  }
  games.forEach(m => {
    const l = idOf('local', m)
    const v = idOf('visit', m)
    if (!l || !v) return
    const lp = Number(m.local_points) || 0
    const vp = Number(m.visit_points) || 0
    const A = get(l)
    const B = get(v)
    A.pj++; B.pj++
    A.opps.push(v); B.opps.push(l)
    // Forfeit sin nadie presente: derrota para ambos.
    if (m.forfeit === 'both') { A.p++; B.p++; A.results.push('P'); B.results.push('P'); return }
    A.pf += lp; A.pc += vp; B.pf += vp; B.pc += lp
    if (lp > vp) { A.g++; B.p++; A.results.push('G'); B.results.push('P') }
    else if (vp > lp) { B.g++; A.p++; A.results.push('P'); B.results.push('G') }
    else { A.e++; B.e++; A.results.push('E'); B.results.push('E') }
  })

  const pct = (a: Acc) => (a.pj ? (a.g + a.e / 2) / a.pj : 0)
  const rows = teams
    .filter(t => (acc.get(String(t.id))?.pj || 0) > 0)
    .map(t => {
      const a = acc.get(String(t.id)) as Acc
      const diffPerGame = (a.pf - a.pc) / a.pj
      const sos = a.opps.reduce((s, o) => s + pct(acc.get(o) as Acc), 0) / a.opps.length
      const form = a.results.slice(-5)
      const formScore = form.reduce((s, r) => s + (r === 'G' ? 1 : r === 'E' ? 0.5 : 0), 0) / form.length
      return { team: t, a, winPct: pct(a), diffPerGame, sos, form, formScore }
    })

  const maxDiff = Math.max(1, ...rows.map(r => Math.abs(r.diffPerGame)))
  const scored = rows.map(r => {
    const diffNorm = (r.diffPerGame / maxDiff + 1) / 2
    const score = 100 * (POWER_WEIGHTS.record * r.winPct + POWER_WEIGHTS.diff * diffNorm + POWER_WEIGHTS.sos * r.sos + POWER_WEIGHTS.form * r.formScore)
    return { ...r, score: Math.round(score * 10) / 10 }
  })
  scored.sort((x, y) => y.score - x.score || y.winPct - x.winPct || y.diffPerGame - x.diffPerGame || String(x.team.name).localeCompare(String(y.team.name)))
  return scored
}

/** Ranking actual con flechas contra la jornada anterior. */
export function powerRanking(matches: MatchLike[], teams: TeamLike[]): PowerRow[] {
  const now = compute(matches, teams)
  const dates = [...new Set(matches.filter(played).map(m => m.date || ''))].sort()
  const lastDate = dates[dates.length - 1]
  const before = dates.length > 1 ? compute(matches.filter(m => (m.date || '') < (lastDate as string)), teams) : []
  const prevRank = new Map(before.map((r, i) => [String(r.team.id), i + 1]))

  return now.map((r, i) => {
    const prev = prevRank.get(String(r.team.id))
    return {
      id: r.team.id,
      team: r.team,
      rank: i + 1,
      score: r.score,
      pj: r.a.pj,
      g: r.a.g,
      p: r.a.p,
      e: r.a.e,
      winPct: r.winPct,
      diffPerGame: Math.round(r.diffPerGame * 10) / 10,
      sos: Math.round(r.sos * 1000) / 1000,
      form: r.form,
      move: prev == null ? null : prev - (i + 1)
    }
  })
}
