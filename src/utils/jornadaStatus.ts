// Rediseño 2027 · Estado de una jornada a partir de sus partidos.
// Lo usan el Panel y la lista de Jornadas del admin.

export type JornadaState = 'CERRADA' | 'EN CURSO' | 'PROGRAMADA' | 'BORRADOR'

type MatchLike = { status?: string | null }

const DONE = new Set(['Terminado', 'Por aprobar'])

export function countResults(matches: MatchLike[]) {
  const total = matches.length
  const done = matches.filter(m => DONE.has(m.status ?? '')).length
  return { total, done }
}

export function jornadaState(matches: MatchLike[], date?: string | null): JornadaState {
  const { total, done } = countResults(matches)
  if (total === 0) return 'BORRADOR'
  if (done === total) return 'CERRADA'
  const today = new Date().toISOString().slice(0, 10)
  if (done > 0 || (date && date <= today)) return 'EN CURSO'
  return 'PROGRAMADA'
}

/** Color del punto de estado, en variables del sistema. */
export const JORNADA_STATE_COLOR: Record<JornadaState, string> = {
  'CERRADA': 'var(--ink)',
  'EN CURSO': 'var(--accent)',
  'PROGRAMADA': 'var(--info, #2563EB)',
  'BORRADOR': 'var(--faint)'
}
