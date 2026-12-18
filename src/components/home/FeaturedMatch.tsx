import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { getContrastText, isValidHex } from '../../utils/colorMath'
import { isMatchLive } from '../../utils/liveMatch'
import { subscribeMatch } from '../../services/live.service'

import './FeaturedMatch.css'

// Mejoras · B1.1 — Diseño del Inicio "Marcador": el partido de la jornada en
// grande, cada equipo con su color. Último partido terminado de la categoría;
// si todavía no hay ninguno, el próximo. Mejoras · A2: si hay uno en vivo,
// se muestra ese con su marcador al momento.

type Team = { id?: number | string; name?: string; primary_color?: string | null }
type Match = {
  id: number | string
  date?: string | null
  hour?: string | null
  status?: string | null
  local_points?: number | null
  visit_points?: number | null
  live_since?: string | null
  local_team?: Team | null
  visit_team?: Team | null
  matchday_id?: number | string | null
}

const finished = (m: Match) => m.status === 'Terminado' && m.local_points != null && m.visit_points != null

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
function shortDate(iso?: string | null) {
  if (!iso) return ''
  const [, m, d] = iso.slice(0, 10).split('-').map(Number)
  return m && d ? `${d} ${MONTHS[m - 1]}` : ''
}

function sideStyle(team: Team | null | undefined, fallback: string) {
  const bg = isValidHex(team?.primary_color) ? team!.primary_color! : fallback
  return { '--fm-bg': bg, '--fm-fg': getContrastText(bg) } as CSSProperties
}

function FeaturedMatch({ match: initial, leagueSlug, label }: { match: Match; leagueSlug: string; label?: string | null }) {
  // Mejoras · A2: mientras no termina, el marcador llega en tiempo real.
  const [patch, setPatch] = useState<{ id: Match['id']; data: Partial<Match> } | null>(null)
  const initialDone = finished(initial)
  useEffect(() => {
    if (initialDone) return
    return subscribeMatch(initial.id, row => setPatch({
      id: initial.id,
      data: { status: row.status, local_points: row.local_points, visit_points: row.visit_points, live_since: row.live_since }
    }))
  }, [initial.id, initialDone])
  const match = patch && patch.id === initial.id ? { ...initial, ...patch.data } : initial

  const done = finished(match)
  const live = !done && isMatchLive(match)
  const showScore = done || live
  const a = match.local_points ?? 0
  const b = match.visit_points ?? 0
  const aWon = done && a > b
  const bWon = done && b > a
  const head = live ? 'En vivo' : done ? 'Partido destacado · Final' : `Próximo partido · ${[shortDate(match.date), match.hour?.slice(0, 5)].filter(Boolean).join(' · ')}`

  return (
    <Link to={`/${leagueSlug}/partido/${match.id}`} className={`ftm fs-rise${live ? ' is-live' : ''}`} aria-label={`${live ? 'En vivo: ' : ''}${match.local_team?.name} ${showScore ? `${a} a ${b}` : 'contra'} ${match.visit_team?.name}`}>
      <div className="ftm-head">
        <span>{live && <span className="fs-live ftm-live-dot" aria-hidden="true" />}{head}</span>
        {label && <span>{label}</span>}
      </div>
      <div className="ftm-sides">
        <div className={`ftm-side ${aWon ? 'is-win' : bWon ? 'is-loss' : ''}`} style={sideStyle(match.local_team, '#2A2A30')}>
          <span className="ftm-team">
            {match.local_team?.name || 'Local'}
            {aWon && <span className="ftm-win">Gana</span>}
          </span>
          {showScore && <span className="ftm-score">{a}</span>}
        </div>
        <div className={`ftm-side is-right ${bWon ? 'is-win' : aWon ? 'is-loss' : ''}`} style={sideStyle(match.visit_team, '#55555F')}>
          <span className="ftm-team">
            {bWon && <span className="ftm-win">Gana</span>}
            {match.visit_team?.name || 'Visita'}
          </span>
          {showScore && <span className="ftm-score">{b}</span>}
        </div>
        {!showScore && <span className="ftm-vs" aria-hidden="true">VS</span>}
      </div>
    </Link>
  )
}

export default FeaturedMatch
