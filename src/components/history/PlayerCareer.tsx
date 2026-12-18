import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { SectionHeader } from '../ui'
import { getPlayerCareerKey } from '../../services/history.service.js'
import { playerCareer, STAT_FIELDS } from '../../utils/history'
import type { StatField } from '../../utils/history'
import { useSeasonResults } from './useSeasonResults'

import './ProfileHistory.css'

// Mejoras · A8 — carrera del jugador: una fila por temporada cerrada,
// totales y su lugar en el salón de la fama. Sin historia, no se muestra.

function PlayerCareer({ leagueId, leagueSlug, playerId, statLabels, statKeys = STAT_FIELDS.slice(0, 4), className }: {
  leagueId: number | string
  leagueSlug: string
  playerId: number | string
  statLabels: Record<string, string>
  /** Mejoras · C1 — estadísticas que usa la liga. */
  statKeys?: readonly StatField[]
  className?: string
}) {
  const results = useSeasonResults(leagueId)
  const [careerKey, setCareerKey] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getPlayerCareerKey(playerId).then(key => { if (alive) setCareerKey(key) })
    return () => { alive = false }
  }, [playerId])

  const career = playerCareer(results, careerKey)
  if (!career) return null

  return (
    <section className={className}>
      <SectionHeader
        title="Carrera"
        eyebrow={`${career.seasons} temporada${career.seasons === 1 ? '' : 's'} cerrada${career.seasons === 1 ? '' : 's'}${career.titles ? ` · ${career.titles} título${career.titles === 1 ? '' : 's'}` : ''}`}
        action={<Link to={`/${leagueSlug}/historia`} className="ph-link fs-underline">Ver Historia</Link>}
      />
      <div className="ph-totals">
        {statKeys.map(f => (
          <div key={f} className="ph-total">
            <b className="fs-num">{career.totals[f]}</b>
            <span>{statLabels[f]}</span>
            {career.ranks[f] && career.ranks[f]! <= 10 && <em>#{career.ranks[f]} histórico</em>}
          </div>
        ))}
      </div>
      <div className="ph-table-wrap">
        <table className="ph-table">
          <thead>
            <tr>
              <th scope="col">Temporada</th>
              <th scope="col">Equipo</th>
              {statKeys.map(f => <th key={f} scope="col" className="is-num">{statLabels[f]}</th>)}
            </tr>
          </thead>
          <tbody>
            {career.rows.map(r => (
              <tr key={r.resultId}>
                <th scope="row">{r.season}<span>{r.category}</span></th>
                <td>{r.team}</td>
                {statKeys.map(f => <td key={f} className="is-num fs-num">{r[f]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default PlayerCareer
