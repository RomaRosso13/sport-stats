// Mejoras · B1.1 — Partido para el diseño del Inicio "Marcador": el último
// terminado de la categoría; si aún no hay, el próximo.
// Mejoras · A2: si hay uno en vivo, ese va primero.
import { isMatchLive } from './liveMatch'

type FeaturedCandidate = {
  date?: string | null
  hour?: string | null
  status?: string | null
  local_points?: number | null
  visit_points?: number | null
  live_since?: string | null
}

const finished = (m: FeaturedCandidate) => m.status === 'Terminado' && m.local_points != null && m.visit_points != null
const when = (m: FeaturedCandidate) => `${m.date || ''} ${m.hour || ''}`

export function pickFeaturedMatch<T extends FeaturedCandidate>(matches: T[]): T | null {
  const live = matches.filter(m => isMatchLive(m)).sort((a, b) => when(a).localeCompare(when(b)))
  if (live[0]) return live[0]
  const played = matches.filter(finished).sort((a, b) => when(b).localeCompare(when(a)))
  if (played[0]) return played[0]
  const pending = matches.filter(m => m.status !== 'Terminado' && m.status !== 'Por aprobar' && m.status !== 'Pospuesto').sort((a, b) => when(a).localeCompare(when(b)))
  return pending[0] || null
}

