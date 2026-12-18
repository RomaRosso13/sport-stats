import { Link } from 'react-router-dom'

import { SectionHeader } from '../ui'
import { teamHistory } from '../../utils/history'
import { useSeasonResults } from './useSeasonResults'

import './ProfileHistory.css'

// Mejoras · A8 — historial del equipo en las temporadas cerradas. Si el
// equipo no tiene historia todavía, no se muestra nada.

function TeamHistory({ leagueId, leagueSlug, lineageKey, teamName, className }: {
  leagueId: number | string
  leagueSlug: string
  lineageKey?: string | null
  teamName: string
  className?: string
}) {
  const results = useSeasonResults(leagueId)
  const rows = teamHistory(results, lineageKey, lineageKey ? undefined : teamName)
  if (!rows.length) return null
  const titles = rows.filter(r => r.champion).length

  return (
    <section className={className}>
      <SectionHeader
        title="Historial"
        eyebrow={`${rows.length} temporada${rows.length === 1 ? '' : 's'} cerrada${rows.length === 1 ? '' : 's'}${titles ? ` · ${titles} título${titles === 1 ? '' : 's'}` : ''}`}
        action={<Link to={`/${leagueSlug}/historia`} className="ph-link fs-underline">Ver Historia</Link>}
      />
      {titles > 0 && (
        <div className="ph-trophies" aria-label={`${titles} título${titles === 1 ? '' : 's'}`}>
          {rows.filter(r => r.champion).map(r => (
            <span key={r.resultId} className="ph-trophy">🏆 {r.season}</span>
          ))}
        </div>
      )}
      <ol className="ph-rows">
        {rows.map(r => (
          <li key={r.resultId} className={`ph-row${r.champion ? ' is-champ' : ''}`}>
            <span className="ph-season">
              <b>{r.season}</b>
              <span>{[r.circuit, r.category].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="ph-record fs-num">{r.record}</span>
            <span className="ph-finish">{r.finish}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default TeamHistory
