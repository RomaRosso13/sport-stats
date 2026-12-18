// Modo cancha unificado: tipos y apoyo compartidos por FieldModeMatch y FieldRoster.

export type FieldPlayer = { id: number; name: string; number?: number | string | null; position?: string | null }
export type FieldTeam = { id: number | string; name: string; primary_color?: string | null }
// Mejoras · C1 — las estadísticas dependen de la liga (las de siempre y hasta 4 propias).
export type StatKey = string
export type StatRow = Partial<Record<StatKey, number>>

/** Presentes primero, luego sin marcar y al final ausentes; dentro, por número. */
export function orderByAttendance(players: FieldPlayer[], attendance: Record<string, boolean | undefined>) {
  const rank = (p: FieldPlayer) => (attendance[p.id] === true ? 0 : attendance[p.id] === false ? 2 : 1)
  return [...players].sort((a, b) => rank(a) - rank(b) || Number(a.number ?? 999) - Number(b.number ?? 999))
}
