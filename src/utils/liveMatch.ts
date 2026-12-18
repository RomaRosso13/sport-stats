/**
 * Mejoras · A2 — ¿El partido está en vivo?
 * Empezó en el modo cancha (live_since), sigue Pendiente y no han pasado más
 * de 4 horas (por si el referi olvidó cerrarlo).
 */
export const LIVE_WINDOW_MS = 4 * 60 * 60 * 1000

type LiveLike = { status?: string | null; live_since?: string | null }

export function isMatchLive(match: LiveLike | null | undefined, now = Date.now()): boolean {
  if (!match?.live_since) return false
  if (match.status && match.status !== 'Pendiente') return false
  const since = Date.parse(match.live_since)
  return Number.isFinite(since) && now - since < LIVE_WINDOW_MS
}

export type PlayKind = 'td' | 'pat1' | 'pat2' | 'safety'

export const PLAY_LABELS: Record<PlayKind, string> = {
  td: 'Touchdown',
  pat1: 'Extra +1',
  pat2: 'Extra +2',
  safety: 'Safety'
}

export type MatchPlay = {
  id: number
  side: 'local' | 'visit'
  kind: PlayKind
  points: number
  period?: number | null
  local_after: number
  visit_after: number
  created_at: string
}
