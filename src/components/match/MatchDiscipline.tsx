import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import { SectionHeader } from '../ui'
import { getSanctionsByMatchIds } from '../../services/discipline.service.js'
import { disciplineByPlayer, KIND_LABELS, REASON_LABELS } from '../../utils/discipline'
import type { Sanction } from '../../utils/discipline'
import { isValidHex } from '../../utils/colorMath'

import './MatchDiscipline.css'

type Team = { id: number | string; name: string; primary_color?: string | null }

// Mejoras · B6 — Disciplina pública del partido: sanciones y comentarios
// del árbitro. Si no hay nada, no se muestra.
function MatchDiscipline({ matchId, notes, localTeam, visitTeam, leagueSlug }: {
  matchId: number | string
  notes?: string | null
  localTeam: Team
  visitTeam: Team
  leagueSlug: string
}) {
  const [sanctions, setSanctions] = useState<{ key: string; rows: Sanction[] } | null>(null)
  const key = String(matchId)

  useEffect(() => {
    let alive = true
    getSanctionsByMatchIds([key])
      .then(rows => { if (alive) setSanctions({ key, rows: (rows || []) as Sanction[] }) })
      .catch(() => { if (alive) setSanctions({ key, rows: [] }) })
    return () => { alive = false }
  }, [key])

  const rows = sanctions?.key === key ? sanctions.rows : []
  const text = (notes || '').trim()
  if (!rows.length && !text) return null

  const byPlayer = disciplineByPlayer(rows)
  const teamOf = (s: Sanction) => (String(s.team_id) === String(visitTeam.id) ? visitTeam : localTeam)

  return (
    <section className="md-discipline">
      <SectionHeader title="Disciplina" eyebrow={rows.length ? `${rows.length} sanci${rows.length === 1 ? 'ón' : 'ones'}` : undefined} />
      {rows.length > 0 && (
        <ul className="mdd-list">
          {rows.map(s => {
            const team = teamOf(s)
            const color = isValidHex(team.primary_color ?? undefined) ? team.primary_color : 'var(--line)'
            const expelledNow = s.kind === 'amonestacion' && byPlayer[s.player_id]?.byDoubleWarning &&
              rows.filter(r => r.player_id === s.player_id && r.kind === 'amonestacion').indexOf(s) === 1
            return (
              <li key={s.id} className="mdd-row" style={{ '--mdd-team': color } as CSSProperties}>
                <span className={`mdd-card is-${s.kind}`} aria-hidden="true" />
                <span className="mdd-text">
                  <Link to={`/${leagueSlug}/jugadores/${s.player_id}`} className="fs-underline">
                    {s.player?.number != null && `#${s.player.number} `}{s.player?.name || 'Jugador'}
                  </Link>
                  <span>
                    {[team.name, KIND_LABELS[s.kind] + (expelledNow ? ' (segunda: expulsado)' : ''), REASON_LABELS[s.reason], s.period ? `${s.period === 1 ? '1er' : '2º'} tiempo` : null].filter(Boolean).join(' · ')}
                  </span>
                  {s.note && <span className="mdd-note">“{s.note}”</span>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {text && (
        <blockquote className="mdd-notes">
          <span className="mdd-notes-label">Comentarios del árbitro</span>
          <p>{text}</p>
        </blockquote>
      )}
    </section>
  )
}

export default MatchDiscipline
