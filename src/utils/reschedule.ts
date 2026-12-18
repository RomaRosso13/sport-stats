/**
 * Mejoras · B3 — Posponer, reprogramar y forfeit: lógica pura (con pruebas).
 */

export const POSTPONE_REASONS = [
  { value: 'lluvia', label: 'Lluvia' },
  { value: 'cancha', label: 'Cancha no disponible' },
  { value: 'acuerdo', label: 'Acuerdo entre equipos' },
  { value: 'arbitro', label: 'Árbitro' },
  { value: 'festivo', label: 'Día festivo' },
  { value: 'otro', label: 'Otro' }
] as const

export const POSTPONED = 'Pospuesto'

export function reasonLabel(value?: string | null) {
  return POSTPONE_REASONS.find(r => r.value === value)?.label || ''
}

type Id = number | string
export type ReschedMatch = {
  id: Id
  status?: string | null
  date?: string | null
  hour?: string | null
  field_id?: Id | null
  branch_id?: Id | null
  local_team_id?: Id | null
  visit_team_id?: Id | null
  local_team?: { id: Id; name?: string } | null
  visit_team?: { id: Id; name?: string } | null
  postponed_reason?: string | null
  original_date?: string | null
  original_hour?: string | null
  forfeit?: 'local' | 'visit' | 'both' | null
  incident_note?: string | null
}

export type MatchIncident = 'pospuesto' | 'reprogramado' | 'forfeit' | null

export function matchIncident(m: ReschedMatch): MatchIncident {
  if (m.status === POSTPONED) return 'pospuesto'
  if (m.status === 'Terminado' && m.forfeit) return 'forfeit'
  if (m.original_date && m.status !== 'Terminado') return 'reprogramado'
  return null
}

const hhmm = (h?: string | null) => (h || '').slice(0, 5)

/** "Águilas no se presentó" · "Ninguno se presentó". */
export function forfeitText(m: ReschedMatch) {
  if (!m.forfeit) return ''
  if (m.forfeit === 'both') return 'Ninguno se presentó'
  const absent = m.forfeit === 'local' ? m.local_team : m.visit_team
  return `${absent?.name || 'Un equipo'} no se presentó`
}

/** Equipo ganador de un forfeit (null si ninguno se presentó). */
export function forfeitWinner(m: ReschedMatch) {
  if (m.forfeit === 'local') return m.visit_team || null
  if (m.forfeit === 'visit') return m.local_team || null
  return null
}

// ---- Fechas (YYYY-MM-DD, sin zona horaria) ----
const toUTC = (d: string) => {
  const [y, mo, da] = d.slice(0, 10).split('-').map(Number)
  return Date.UTC(y, mo - 1, da)
}
const fromUTC = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDays = (d: string, days: number) => fromUTC(toUTC(d) + days * 86400000)
export const daysBetween = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 86400000)

export type JornadaDate = { key: string; date: string | null }
export type ShiftStep = { key: string; from: string; to: string }

/**
 * Recorre una jornada y todas las que siguen (por fecha). `move`: semanas o
 * fecha nueva para la primera. Las fechas en `skip` se saltan (una semana
 * más) y ninguna jornada queda en la misma fecha o antes que la anterior.
 */
export function shiftPlan(jornadas: JornadaDate[], fromKey: string, move: { weeks: number } | { toDate: string }, skip: string[] = []): ShiftStep[] {
  const dated = jornadas.filter(j => j.date).sort((a, b) => (a.date as string).localeCompare(b.date as string))
  const start = dated.findIndex(j => j.key === fromKey)
  if (start < 0) return []
  const first = dated[start].date as string
  const delta = 'weeks' in move ? move.weeks * 7 : daysBetween(first, move.toDate)
  if (delta <= 0) return []
  const skipSet = new Set(skip.map(d => d.slice(0, 10)))

  const steps: ShiftStep[] = []
  let prev: string | null = start > 0 ? (dated[start - 1].date as string) : null
  for (const j of dated.slice(start)) {
    const from = (j.date as string).slice(0, 10)
    let to = addDays(from, delta)
    for (let guard = 0; guard < 104 && (skipSet.has(to) || (prev && to <= prev)); guard++) to = addDays(to, 7)
    steps.push({ key: j.key, from, to })
    prev = to
  }
  return steps
}

export type Conflict = { ok: boolean; text: string }

/**
 * Revisión al reprogramar: cancha ocupada a esa hora y equipos que ya juegan
 * esa noche. `others` = partidos de la temporada (cualquier categoría).
 */
export function rescheduleChecks(match: ReschedMatch, target: { date: string; hour: string; fieldId?: Id | null; fieldName?: string }, others: ReschedMatch[], names: { local?: string; visit?: string } = {}): Conflict[] {
  const sameNight = others.filter(o =>
    String(o.id) !== String(match.id) &&
    o.status !== POSTPONED &&
    (o.date || '').slice(0, 10) === target.date.slice(0, 10)
  )
  const checks: Conflict[] = []
  const fieldLabel = target.fieldName || 'La cancha'
  if (target.fieldId) {
    const busy = sameNight.some(o => String(o.field_id) === String(target.fieldId) && hhmm(o.hour) === hhmm(target.hour))
    checks.push(busy
      ? { ok: false, text: `${fieldLabel} ya tiene partido a las ${hhmm(target.hour)}` }
      : { ok: true, text: `${fieldLabel} libre a las ${hhmm(target.hour)}` })
  }
  const teamOf = (o: ReschedMatch) => [String(o.local_team_id ?? o.local_team?.id), String(o.visit_team_id ?? o.visit_team?.id)]
  ;([
    [match.local_team_id ?? match.local_team?.id, names.local || match.local_team?.name || 'Local'],
    [match.visit_team_id ?? match.visit_team?.id, names.visit || match.visit_team?.name || 'Visitante']
  ] as [Id | undefined, string][]).forEach(([teamId, name]) => {
    const clash = sameNight.find(o => teamOf(o).includes(String(teamId)))
    checks.push(clash
      ? { ok: false, text: `${name} ya juega esa noche a las ${hhmm(clash.hour) || '—'} (doble partido)` }
      : { ok: true, text: `${name} no juega esa noche` })
  })
  return checks
}

/** Fecha en la que se juega un partido (la suya o la de su jornada). */
export function playDate(m: { date?: string | null }, matchdayDate?: string | null) {
  return (m.date || matchdayDate || '').slice(0, 10) || null
}

/** "sáb 12 abr" */
export function shortPlayDate(d?: string | null) {
  if (!d) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  if (!m) return ''
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return date.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(',', '')
}

/** Texto corto del incidente para la línea de abajo del marcador. */
export function incidentText(m: ReschedMatch): string {
  const kind = matchIncident(m)
  if (kind === 'pospuesto') return ['Pospuesto', reasonLabel(m.postponed_reason), 'nueva fecha por definir'].filter(Boolean).join(' · ')
  if (kind === 'reprogramado') {
    const before = [shortPlayDate(m.original_date), hhmm(m.original_hour)].filter(Boolean).join(', ')
    return `Reprogramado${before ? ` · antes ${before}` : ''}`
  }
  if (kind === 'forfeit') return `Forfeit · ${forfeitText(m)}`
  return ''
}
