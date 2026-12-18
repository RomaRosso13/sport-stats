// Mejoras · B6 — Disciplina: etiquetas y resumen por jugador.

export type SanctionKind = 'amonestacion' | 'expulsion'
export type SanctionReason = 'antideportiva' | 'contacto' | 'agresion' | 'arbitro' | 'otro'
export type Sanction = {
  id: number
  match_id: number | string
  player_id: number | string
  team_id?: number | string
  kind: SanctionKind
  reason: SanctionReason
  note?: string | null
  period?: number | null
  created_at?: string
  player?: { id: number; name: string; number?: number | string | null } | null
}

export const KIND_LABELS: Record<SanctionKind, string> = {
  amonestacion: 'Amonestación',
  expulsion: 'Expulsión'
}

export const REASON_LABELS: Record<SanctionReason, string> = {
  antideportiva: 'Conducta antideportiva',
  contacto: 'Contacto ilegal',
  agresion: 'Agresión',
  arbitro: 'Discutir con el árbitro',
  otro: 'Otro'
}

export const REASONS = Object.keys(REASON_LABELS) as SanctionReason[]

export type PlayerDiscipline = { warnings: number; expelled: boolean; byDoubleWarning: boolean }

/** Por jugador en UN partido: dos amonestaciones = expulsión. */
export function disciplineByPlayer(sanctions: Sanction[]): Record<string, PlayerDiscipline> {
  const out: Record<string, PlayerDiscipline> = {}
  sanctions.forEach(s => {
    const row = out[s.player_id] || (out[s.player_id] = { warnings: 0, expelled: false, byDoubleWarning: false })
    if (s.kind === 'amonestacion') row.warnings += 1
    else row.expelled = true
  })
  Object.values(out).forEach(row => {
    if (!row.expelled && row.warnings >= 2) {
      row.expelled = true
      row.byDoubleWarning = true
    }
  })
  return out
}

/** Totales de un jugador en varios partidos (perfil). */
export function disciplineTotals(sanctions: Pick<Sanction, 'match_id' | 'kind'>[]) {
  const byMatch = new Map<string, Pick<Sanction, 'match_id' | 'kind'>[]>()
  sanctions.forEach(s => {
    const k = String(s.match_id)
    byMatch.set(k, [...(byMatch.get(k) || []), s])
  })
  let warnings = 0
  let expulsions = 0
  byMatch.forEach(list => {
    const w = list.filter(s => s.kind === 'amonestacion').length
    warnings += w
    if (list.some(s => s.kind === 'expulsion') || w >= 2) expulsions += 1
  })
  return { warnings, expulsions }
}

export function sanctionText(s: Pick<Sanction, 'kind' | 'reason' | 'note'>) {
  return [KIND_LABELS[s.kind], REASON_LABELS[s.reason], s.note].filter(Boolean).join(' · ')
}
