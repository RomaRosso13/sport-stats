// Mejoras · C2 — ¿Qué necesita mi equipo?
//
// Con los partidos de temporada regular YA PROGRAMADOS que faltan, calcula
// para cada equipo de su grupo (división, o toda la categoría):
//   · clasificado / eliminado (pase lo que pase)
//   · cuántas de sus victorias restantes le aseguran el lugar sin depender
//     de nadie
//   · probabilidad, suponiendo que cada partido es 50/50
// Puntos como la tabla: 2 por victoria, 1 por empate. No se simulan empates.
// Los empates en puntos al final se cuentan como "depende del desempate":
// para asegurar o descartar se toma el caso pesimista.

type TeamLike = { id: number | string; division_id?: number | string | null; active?: boolean | null }
type MatchLike = {
  status?: string | null
  local_team_id?: number | string | null
  visit_team_id?: number | string | null
  local_team?: { id: number | string } | null
  visit_team?: { id: number | string } | null
  local_points?: number | null
  forfeit?: string | null
  visit_points?: number | null
}

export type RaceStatus = 'clasificado' | 'eliminado' | 'en-carrera'
export type RaceRow = {
  id: string
  status: RaceStatus
  /** 0..1 */
  probability: number
  remaining: number
  points: number
  maxPoints: number
  /** Victorias (de sus partidos restantes) que le aseguran el lugar pase lo que pase; null si ni ganando todo lo asegura. */
  winsToClinch: number | null
  exact: boolean
}

const EXACT_LIMIT = 16
const SAMPLES = 4000

const sid = (x: unknown) => String(x ?? '')
const localId = (m: MatchLike) => sid(m.local_team?.id ?? m.local_team_id)
const visitId = (m: MatchLike) => sid(m.visit_team?.id ?? m.visit_team_id)

// Generador determinista (mismos resultados en cada carga).
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}

/** En un escenario final: ¿seguro dentro, seguro fuera o depende del desempate? */
function placement(points: Map<string, number>, id: string, spots: number) {
  const mine = points.get(id) as number
  let above = 0
  let tied = 0
  points.forEach((p, k) => {
    if (k === id) return
    if (p > mine) above++
    else if (p === mine) tied++
  })
  if (above + tied < spots) return 'in'
  if (above >= spots) return 'out'
  return 'tie'
}

function raceForGroup(ids: string[], played: MatchLike[], remaining: MatchLike[], spots: number): RaceRow[] {
  const base = new Map(ids.map(id => [id, 0]))
  played.forEach(m => {
    const l = localId(m)
    const v = visitId(m)
    const lp = Number(m.local_points) || 0
    const vp = Number(m.visit_points) || 0
    if (m.forfeit === 'both') return // derrota para ambos: no suma
    if (lp > vp) { if (base.has(l)) base.set(l, (base.get(l) as number) + 2) }
    else if (vp > lp) { if (base.has(v)) base.set(v, (base.get(v) as number) + 2) }
    else {
      if (base.has(l)) base.set(l, (base.get(l) as number) + 1)
      if (base.has(v)) base.set(v, (base.get(v) as number) + 1)
    }
  })
  // Solo importan los partidos que dan puntos a alguien del grupo.
  const games = remaining.filter(m => base.has(localId(m)) || base.has(visitId(m)))
  const left = new Map(ids.map(id => [id, games.filter(m => localId(m) === id || visitId(m) === id).length]))

  if (ids.length <= spots) {
    return ids.map(id => ({ id, status: 'clasificado', probability: 1, remaining: left.get(id) as number, points: base.get(id) as number, maxPoints: (base.get(id) as number) + 2 * (left.get(id) as number), winsToClinch: 0, exact: true }))
  }

  const exact = games.length <= EXACT_LIMIT
  const total = exact ? 2 ** games.length : SAMPLES
  const random = rng(games.length * 7919 + ids.length * 104729 + spots)

  // Por equipo: escenarios dentro/fuera/empate y, para "victorias para asegurar",
  // el peor caso por número de victorias propias.
  type Acc = { inN: number; tieN: number; outN: number; worstByWins: Map<number, 'in' | 'tie' | 'out'> }
  const acc = new Map<string, Acc>(ids.map(id => [id, { inN: 0, tieN: 0, outN: 0, worstByWins: new Map() }]))
  const order = { in: 0, tie: 1, out: 2 } as const

  for (let s = 0; s < total; s++) {
    const pts = new Map(base)
    const wins = new Map(ids.map(id => [id, 0]))
    games.forEach((m, k) => {
      const localWins = exact ? ((s >> k) & 1) === 0 : random() < 0.5
      const w = localWins ? localId(m) : visitId(m)
      if (pts.has(w)) {
        pts.set(w, (pts.get(w) as number) + 2)
        wins.set(w, (wins.get(w) as number) + 1)
      }
    })
    ids.forEach(id => {
      const res = placement(pts, id, spots)
      const a = acc.get(id) as Acc
      if (res === 'in') a.inN++
      else if (res === 'out') a.outN++
      else a.tieN++
      const w = wins.get(id) as number
      const prev = a.worstByWins.get(w)
      if (!prev || order[res] > order[prev]) a.worstByWins.set(w, res)
    })
  }

  return ids.map(id => {
    const a = acc.get(id) as Acc
    const points = base.get(id) as number
    const rem = left.get(id) as number
    const probability = (a.inN + a.tieN * 0.5) / total
    let status: RaceStatus = 'en-carrera'
    if (exact) {
      if (a.inN === total) status = 'clasificado'
      else if (a.outN === total) status = 'eliminado'
    } else {
      // Sin enumerar todo: cotas seguras.
      const maxOf = (k: string) => (base.get(k) as number) + 2 * (left.get(k) as number)
      const mine = points
      const canReach = ids.filter(k => k !== id && maxOf(k) >= mine).length
      const alreadyAbove = ids.filter(k => k !== id && (base.get(k) as number) > mine + 2 * rem).length
      if (canReach < spots) status = 'clasificado'
      else if (alreadyAbove >= spots) status = 'eliminado'
    }
    // Menor número de victorias propias con el que, en el peor caso, queda dentro.
    let winsToClinch: number | null = null
    if (status === 'clasificado') winsToClinch = 0
    else if (status !== 'eliminado' && exact) {
      for (let w = 0; w <= rem; w++) {
        let ok = true
        for (let x = w; x <= rem; x++) {
          const worst = a.worstByWins.get(x)
          if (worst && worst !== 'in') { ok = false; break }
        }
        if (ok) { winsToClinch = w; break }
      }
    }
    return { id, status, probability: status === 'clasificado' ? 1 : status === 'eliminado' ? 0 : probability, remaining: rem, points, maxPoints: points + 2 * rem, winsToClinch, exact }
  })
}

/**
 * @param matches partidos de temporada regular de la categoría (jugados y por jugar)
 * @param spots   cuántos clasifican (por división si hay divisiones)
 */
export function playoffRace(matches: MatchLike[], teams: TeamLike[], spots: number | null | undefined): Record<string, RaceRow> {
  if (!spots || spots < 1) return {}
  const active = teams.filter(t => t.active !== false)
  const played = matches.filter(m => m.status === 'Terminado')
  const remaining = matches.filter(m => m.status !== 'Terminado' && localId(m) && visitId(m))
  const hasDivisions = active.some(t => t.division_id != null)
  const groups = new Map<string, string[]>()
  active.forEach(t => {
    const key = hasDivisions ? sid(t.division_id ?? 'sin') : 'all'
    groups.set(key, [...(groups.get(key) || []), sid(t.id)])
  })
  const out: Record<string, RaceRow> = {}
  groups.forEach(ids => raceForGroup(ids, played, remaining, spots).forEach(r => { out[r.id] = r }))
  return out
}

/** Frase corta para el perfil del equipo. */
export function raceMessage(r: RaceRow | undefined) {
  if (!r) return null
  if (r.status === 'clasificado') return 'Ya está en playoffs, pase lo que pase.'
  if (r.status === 'eliminado') return 'Ya no puede clasificar a playoffs.'
  if (r.remaining === 0) return 'Ya jugó todo: depende de los resultados de los demás.'
  if (r.winsToClinch != null) {
    const w = r.winsToClinch
    return w === r.remaining
      ? `Clasifica seguro si gana sus ${r.remaining} partido${r.remaining === 1 ? '' : 's'} restante${r.remaining === 1 ? '' : 's'}.`
      : `Clasifica seguro si gana ${w} de sus ${r.remaining} partidos restantes.`
  }
  return 'Aunque gane todo, también necesita que otros pierdan.'
}
