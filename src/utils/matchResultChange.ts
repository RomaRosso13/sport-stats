// Rediseño 2027: la regla de cómo cambia un partido al capturar resultados,
// compartida por el renglón de la lista (MatchRow) y el modo cancha.
//
// Un referi no marca manualmente "Por aprobar": en cuanto ajusta el marcador
// de un partido pendiente, el estado avanza solo.

export type MatchStatus = 'Pendiente' | 'Por aprobar' | 'Terminado'
export type ResultField = 'local_score' | 'away_score' | 'status'

export const MATCH_STATUSES: MatchStatus[] = ['Pendiente', 'Por aprobar', 'Terminado']

export function applyMatchChange<T extends { status?: string | null }>(
  match: T,
  field: ResultField,
  value: number | string,
  isReferee: boolean
): T {
  const changes: Record<string, unknown> = { [field]: value }
  if (isReferee && (field === 'local_score' || field === 'away_score') && match.status === 'Pendiente') {
    changes.status = 'Por aprobar'
  }
  return { ...match, ...changes }
}

export function statusClass(status?: string | null) {
  return status === 'Terminado' ? 'finished' : status === 'Por aprobar' ? 'review' : 'pending'
}
