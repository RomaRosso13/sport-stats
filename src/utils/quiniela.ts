// Mejoras · A10 — Quiniela de la jornada: reglas puras (las mismas que
// aplica la base de datos en 2026-12-18_quiniela.sql; aquí solo sirven
// para pintar la pantalla, la base de datos es la que decide).

export type Side = 'local' | 'visit'
export type LockMode = 'match' | 'matchday'

export type QMatch = {
  id: number | string
  status?: string | null
  type?: string | null
  date?: string | null
  hour?: string | null
  live_since?: string | null
  forfeit?: string | null
  local_points?: number | null
  visit_points?: number | null
}

export type QPick = { pick: Side; local_score?: number | null; visit_score?: number | null }

export type QSession = { playerId: string; token: string; nickname: string }

/** ¿Este partido entra en la quiniela? (nunca scrimmage; playoffs según la liga). */
export function isEligible(m: QMatch, includePlayoffs: boolean): boolean {
  const type = m.type || 'Regular'
  if (type === 'Scrimmage') return false
  return includePlayoffs || type === 'Regular'
}

/** Fecha y hora de inicio, en la hora del celular. */
export function kickoff(date?: string | null, hour?: string | null): number | null {
  const d = (date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null
  const h = /^\d{2}:\d{2}/.test(hour || '') ? (hour as string).slice(0, 5) : '23:59'
  const t = new Date(`${d}T${h}:00`).getTime()
  return Number.isFinite(t) ? t : null
}

/**
 * ¿Ya no se puede votar? Pospuesto sigue abierto; con resultado o en vivo
 * se cierra; si no, a la hora del partido (o de la jornada, `jornadaStart`).
 */
export function isLocked(m: QMatch, now: number, jornadaStart?: number | null): boolean {
  if (m.status === 'Pospuesto') return false
  if ((m.status || 'Pendiente') !== 'Pendiente' || m.live_since) return true
  const start = jornadaStart ?? kickoff(m.date, m.hour)
  return start != null && now >= start
}

/** Primer partido de la noche (para cerrar "al empezar la jornada"). */
export function jornadaStart(matches: QMatch[], jornadaDate: string): number | null {
  const day = jornadaDate.slice(0, 10)
  const times = matches
    .filter(m => (m.date || day).slice(0, 10) === day)
    .map(m => kickoff(m.date || day, m.hour))
    .filter((t): t is number => t != null)
  return times.length ? Math.min(...times) : null
}

/** Quién ganó: 'local' | 'visit' | null (sin resultado, empate o nadie se presentó). */
export function winnerOf(m: QMatch): Side | null {
  if (m.status !== 'Terminado' || m.forfeit === 'both') return null
  const lp = m.local_points ?? 0
  const vp = m.visit_points ?? 0
  return lp > vp ? 'local' : vp > lp ? 'visit' : null
}

export type PickOutcome = 'hit' | 'miss' | 'void' | 'pending'

/** Resultado de un voto: acierto, fallo, no cuenta (empate / nadie) o pendiente. */
export function pickOutcome(m: QMatch, p?: QPick | null): PickOutcome {
  if (m.status !== 'Terminado') return 'pending'
  const w = winnerOf(m)
  if (!w) return 'void'
  return p?.pick === w ? 'hit' : 'miss'
}

/** Qué tan lejos quedó el marcador (null si no puso o fue forfeit). */
export function scoreGap(m: QMatch, p?: QPick | null): number | null {
  if (!p || m.status !== 'Terminado' || m.forfeit) return null
  if (p.local_score == null || p.visit_score == null) return null
  return Math.abs(p.local_score - (m.local_points ?? 0)) + Math.abs(p.visit_score - (m.visit_points ?? 0))
}

/** Resumen de una jornada para "Mis aciertos". */
export function summarize(matches: QMatch[], picks: Record<string, QPick | undefined>) {
  let hits = 0
  let decided = 0
  for (const m of matches) {
    const p = picks[String(m.id)]
    if (!p) continue
    const o = pickOutcome(m, p)
    if (o === 'hit') hits++
    if (o === 'hit' || o === 'miss') decided++
  }
  return { hits, decided }
}

/** Porcentaje de la gente que votó por cada lado. */
export function crowdShare(local: number, visit: number) {
  const total = local + visit
  if (!total) return null
  const pct = Math.round((local / total) * 100)
  return { local: pct, visit: 100 - pct, total }
}

/** Apodo: 3 a 20 letras, números, espacio, punto, guion o guion bajo. */
export function nicknameError(raw: string): string | null {
  const v = raw.trim().replace(/\s+/g, ' ')
  if (v.length < 3 || v.length > 20) return 'El apodo debe tener de 3 a 20 caracteres'
  if (!/^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_. -]+$/.test(v)) return 'Usa solo letras, números, espacio, punto o guion'
  return null
}

// --- Sesión en el celular -------------------------------------------------
const KEY = (leagueId: number | string) => `fs-quiniela:${leagueId}`

export function loadSession(leagueId: number | string): QSession | null {
  try {
    const raw = localStorage.getItem(KEY(leagueId))
    const s = raw ? JSON.parse(raw) : null
    return s?.playerId && s?.token ? s : null
  } catch {
    return null
  }
}

export function saveSession(leagueId: number | string, s: QSession) {
  try { localStorage.setItem(KEY(leagueId), JSON.stringify(s)) } catch { /* modo privado */ }
}

export function clearSession(leagueId: number | string) {
  try { localStorage.removeItem(KEY(leagueId)) } catch { /* modo privado */ }
}
