import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useParams } from 'react-router-dom'
import TeamLogo from '../common/TeamLogo'
import { isValidHex } from '../../utils/colorMath'
import './PlayerStatsTable.css'

const INITIAL_LIMIT = 10

// Rediseño 2027 · Ranking de una estadística: renglones editoriales con el
// lugar, el dorsal en el color del equipo y la cifra grande a la derecha.
// La barra de fondo muestra la proporción contra el líder.
function PlayerStatsTable({ title, statKey, statLabel, data }) {
  const { leagueSlug } = useParams()
  const [expanded, setExpanded] = useState(false)
  const hasData = data && data.length > 0
  const hasMore = hasData && data.length > INITIAL_LIMIT
  const visibleData = expanded ? data : (data || []).slice(0, INITIAL_LIMIT)
  const top = hasData ? Number(data[0][statKey]) || 1 : 1

  return (
    <section className="player-stats-table">
      <header className="pst-head">
        <h3>{title}</h3>
        {hasData && (
          <span className="pst-count">
            {data.length} jugador{data.length === 1 ? '' : 'es'}
          </span>
        )}
      </header>

      {!hasData ? (
        <p className="pst-empty">Aún no hay estadísticas registradas</p>
      ) : (
        <>
          <ol className="pst-list">
            {visibleData.map((player, index) => {
              const color = isValidHex(player.teamColor) ? player.teamColor : 'var(--ink)'
              const pct = Math.max(4, Math.round((Number(player[statKey]) / top) * 100))
              return (
                <li
                  key={player.id}
                  className={`pst-row fs-rise ${index === 0 ? 'is-lead' : ''}`}
                  style={{ '--i': Math.min(index, 12), '--c': color, '--pct': `${pct}%` } as CSSProperties}
                >
                  <span className="pst-rank">{index + 1}</span>
                  <span className="pst-num" aria-hidden="true">{player.number ?? '–'}</span>

                  <Link to={`/${leagueSlug}/jugadores/${player.id}`} className="pst-player">
                    {player.number != null && <span className="fs-sr-only">Número {player.number}, </span>}
                    {player.name}
                  </Link>

                  {player.teamId ? (
                    <Link to={`/${leagueSlug}/equipos/${player.teamId}`} className="pst-team">
                      <TeamLogo logoUrl={player.teamLogo} name={player.team} alt="" className="pst-team-logo" />
                      <span>{player.team}</span>
                    </Link>
                  ) : (
                    <span className="pst-team">{player.team || '—'}</span>
                  )}

                  <span className="pst-value">
                    {player[statKey]}
                    <span className="fs-sr-only"> {statLabel}</span>
                  </span>
                  <span className="pst-bar" aria-hidden="true" />
                </li>
              )
            })}
          </ol>

          {hasMore && (
            <button
              type="button"
              className="pst-more"
              onClick={() => setExpanded(prev => !prev)}
            >
              {expanded ? 'Ver menos' : `Ver los ${data.length} jugadores`}
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default PlayerStatsTable
