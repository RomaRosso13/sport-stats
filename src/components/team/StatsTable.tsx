import type { CSSProperties } from "react"
import { Link, useParams } from "react-router-dom"
import { Dorsal } from "../player/Dorsal"
import "./StatsLeaders.css"

// Rediseño 2027 · Líderes de una estadística. El #1 es un Dorsal grande
// relleno con su número y el total; el 2º y 3º van abajo como renglones.
// Misma firma de siempre (title, statKey, data) para no tocar a quien lo usa.
// `withCategory` agrega la categoría/división (ranking general de la liga).
function StatsTable({ title, statKey, data, index = 0, withCategory = false }) {
  const { leagueSlug } = useParams()
  const hasData = data && data.length > 0
  const leader = hasData ? data[0] : null
  const rest = hasData ? data.slice(1, 3) : []

  return (
    <section className="fs-leader fs-rise" style={{ "--i": index } as CSSProperties}>
      <h3 className="fs-leader-title">{title}</h3>

      {!hasData ? (
        <p className="fs-leader-empty">Aún no hay estadísticas</p>
      ) : (
        <>
          <Dorsal
            lead
            number={leader.number}
            name={leader.name}
            detail={withCategory && leader.categoryLabel ? `${leader.team ?? ""} · ${leader.categoryLabel}` : leader.team}
            color={leader.teamColor}
            stat={{ value: leader[statKey], label: title }}
            to={`/${leagueSlug}/jugadores/${leader.id}`}
          />

          {rest.length > 0 && (
            <ol className="fs-leader-rest" start={2}>
              {rest.map(p => (
                <li key={p.id}>
                  <Link to={`/${leagueSlug}/jugadores/${p.id}`} className="fs-leader-row">
                    <span className="fs-leader-num" style={{ color: p.teamColor || undefined }}>{p.number ?? "–"}</span>
                    <span className="fs-leader-name">{p.name}<small>{withCategory && p.categoryLabel ? `${p.team ?? ""} · ${p.categoryLabel}` : p.team}</small></span>
                    <span className="fs-leader-val">{p[statKey]}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  )
}

export default StatsTable
