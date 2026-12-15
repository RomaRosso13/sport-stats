import type { CSSProperties } from "react"
import ScoreLine from "./ScoreLine"
import "./PlayoffBracket.css"

const ROUNDS = [
  { stage: 'Cuartos', label: 'Cuartos de final' },
  { stage: 'Semifinal', label: 'Semifinal' },
  { stage: 'Final', label: 'Final' }
]

// Rediseño 2027 · Cuadro de eliminación: cada partido es un ScoreLine apilado
// (sin tarjetas); las rondas se conectan con líneas finas.
function PlayoffBracket({ matchesByStage, championId }) {
  return (
    <div className="bracket">
      {ROUNDS.map(({ stage, label }, roundIndex) => {
        const matches = matchesByStage[stage] || []
        const items = matches.length > 0 ? matches : [null]
        const isLastRound = roundIndex === ROUNDS.length - 1

        return (
          <div key={stage} className={`bracket-round ${isLastRound ? 'is-final' : ''}`}>
            <h3 className="bracket-round-title">{label}</h3>

            <div className="bracket-matches">
              {items.map((match, i) => (
                <div
                  key={match?.id ?? `${stage}-placeholder-${i}`}
                  className={`bracket-match-wrap ${!isLastRound ? 'has-connector' : ''}`}
                  style={{ '--i': roundIndex * 4 + i } as CSSProperties}
                >
                  {match ? (
                    <ScoreLine
                      match={match}
                      size="sm"
                      layout="stacked"
                      championId={championId}
                      index={roundIndex * 4 + i}
                      meta=""
                    />
                  ) : (
                    <div className="bracket-tbd fs-rise">Por definir</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default PlayoffBracket
