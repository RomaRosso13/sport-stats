import { useParams } from 'react-router-dom'
import { Dorsal, DorsalGrid } from '../player/Dorsal'
import { SectionHeader } from '../ui'
import './CompletePlayersCard.css'

// Rediseño 2027 · Jugadores más completos: una fila de dorsales; el primero
// va relleno y cada uno lista su lugar en cada estadística.
function CompletePlayersCard({ players, statLabels }) {
  const { leagueSlug } = useParams()

  if (!players || players.length === 0) return null

  return (
    <section className="complete-players">
      <SectionHeader title="Jugadores más completos" eyebrow="Ranking combinado de todas las estadísticas" />
      <DorsalGrid min={190}>
        {players.map((player, index) => (
          <Dorsal
            key={player.id}
            lead={index === 0}
            badge={`#${index + 1}`}
            number={player.number}
            name={player.name}
            detail={player.team || '—'}
            color={player.teamColor}
            to={`/${leagueSlug}/jugadores/${player.id}`}
            index={index}
          >
            <span className="complete-ranks">
              {Object.entries(player.ranks).map(([statKey, rank]) => (
                <span key={statKey} className="complete-rank">
                  {statLabels[statKey]} <b>#{String(rank)}</b>
                </span>
              ))}
            </span>
          </Dorsal>
        ))}
      </DorsalGrid>
    </section>
  )
}

export default CompletePlayersCard
