import { PLAYOFF_STAGES } from './matchStages'

// Mejoras · D1 — Lógica pura de las plantillas nuevas (sin canvas), para
// poder probarla.

/** El partido entre los dos mejor colocados (suma de lugares más baja). */
export function pickMatchOfTheDay(games, standingsById = {}) {
  const pending = games.filter(g => g.status !== 'Terminado' && g.status !== 'Por aprobar')
  if (pending.length < 2) return null
  let best = null
  let bestScore = Infinity
  pending.forEach(g => {
    const l = standingsById[g.local_team?.id]
    const v = standingsById[g.visit_team?.id]
    if (!l?.pj || !v?.pj || !l.lugar || !v.lugar) return
    const score = l.lugar + v.lugar + Math.abs(l.lugar - v.lugar) * 0.5
    if (score < bestScore) { bestScore = score; best = g }
  })
  return best
}

/** Columnas del cuadro: desde la primera ronda con partidos hasta la Final. */
export function bracketColumns(matchesByStage) {
  const first = PLAYOFF_STAGES.findIndex(s => (matchesByStage[s] || []).length)
  if (first < 0) return []
  const cols = []
  let expected = 0
  PLAYOFF_STAGES.slice(first).forEach((stage, i) => {
    const real = matchesByStage[stage] || []
    const count = i === 0 ? real.length : Math.max(real.length, Math.ceil(expected / 2))
    cols.push({ stage, label: stage, slots: Array.from({ length: count }, (_, k) => real[k] || null) })
    expected = count
  })
  return cols
}

