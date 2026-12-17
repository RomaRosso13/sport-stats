// Modo cancha unificado: tipos y apoyo compartidos por FieldModeMatch y FieldRoster.

export type FieldPlayer = { id: number; name: string; number?: number | string | null; position?: string | null }
export type FieldTeam = { id: number | string; name: string; primary_color?: string | null }
export type StatRow = { touchdown?: number; touchdown_pass?: number; sacks?: number; interceptions?: number }
export type StatKey = 'touchdown' | 'touchdown_pass' | 'sacks' | 'interceptions'

export const STAT_SHORT: Record<StatKey, string> = {
  touchdown: 'TD',
  touchdown_pass: 'Pase TD',
  sacks: 'Sack',
  interceptions: 'Int.'
}

/** Presentes primero, luego sin marcar y al final ausentes; dentro, por número. */
export function orderByAttendance(players: FieldPlayer[], attendance: Record<string, boolean | undefined>) {
  const rank = (p: FieldPlayer) => (attendance[p.id] === true ? 0 : attendance[p.id] === false ? 2 : 1)
  return [...players].sort((a, b) => rank(a) - rank(b) || Number(a.number ?? 999) - Number(b.number ?? 999))
}
