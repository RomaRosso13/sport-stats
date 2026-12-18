import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import { isValidHex } from '../../utils/colorMath'
import { POWER_WEIGHTS } from '../../utils/powerRanking'
import type { PowerRow } from '../../utils/powerRanking'

import './PowerRanking.css'

// Mejoras · C3 — Ranking de poder (pestaña en Tabla y módulo de Inicio).

function Move({ move }: { move: number | null }) {
  if (move == null) return <span className="pr-move is-new" title="Entra al ranking">Nuevo</span>
  if (move === 0) return <span className="pr-move is-same" aria-label="Sin cambio">–</span>
  const up = move > 0
  return (
    <span className={`pr-move ${up ? 'is-up' : 'is-down'}`} aria-label={`${up ? 'Sube' : 'Baja'} ${Math.abs(move)}`}>
      {up ? '▲' : '▼'}{Math.abs(move)}
    </span>
  )
}

const pctText = (x: number) => x.toFixed(3).replace(/^0/, '')
const recordText = (r: PowerRow) => (r.e ? `${r.g}–${r.p}–${r.e}` : `${r.g}–${r.p}`)

function PowerRanking({ rows, leagueSlug, compact = false, limit }: {
  rows: PowerRow[]
  leagueSlug: string
  compact?: boolean
  limit?: number
}) {
  const shown = limit ? rows.slice(0, limit) : rows
  if (!rows.length) return <p className="pr-empty">El ranking aparece cuando se juegue el primer partido.</p>
  const top = rows[0]?.score || 100

  return (
    <div className={`pr${compact ? ' is-compact' : ''}`}>
      <ol className="pr-list">
        {shown.map((r, i) => {
          const color = isValidHex(r.team.primary_color ?? undefined) ? r.team.primary_color : 'var(--muted)'
          return (
            <li key={r.id} className="pr-row" style={{ '--pr-color': color, '--i': Math.min(i, 12), '--w': r.score / top } as CSSProperties}>
              <span className="pr-rank fs-num">{r.rank}</span>
              <Move move={r.move} />
              <span className="pr-team">
                <Link to={`/${leagueSlug}/equipos/${r.id}`} className="pr-name">{r.team.name}</Link>
                {!compact && (
                  <span className="pr-facts">
                    <span>{recordText(r)}</span>
                    <span>{r.diffPerGame > 0 ? '+' : ''}{r.diffPerGame} pts/partido</span>
                    <span>Rivales {pctText(r.sos)}</span>
                    <span className="pr-form" aria-label={`Últimos: ${r.form.join(' ')}`}>
                      {r.form.map((f, k) => <span key={k} className={`pr-f is-${f}`}>{f}</span>)}
                    </span>
                  </span>
                )}
                <span className="pr-bar" aria-hidden="true"><span /></span>
              </span>
              <span className="pr-score fs-num">{r.score.toFixed(1)}</span>
            </li>
          )
        })}
      </ol>
      {!compact && (
        <p className="pr-note">
          Puntaje de 0 a 100: récord ({POWER_WEIGHTS.record * 100} %), diferencia de puntos ({POWER_WEIGHTS.diff * 100} %),
          fuerza de los rivales ({POWER_WEIGHTS.sos * 100} %) y últimos 5 partidos ({POWER_WEIGHTS.form * 100} %).
          Las flechas comparan con la jornada anterior. Solo cuenta la temporada regular.
        </p>
      )}
    </div>
  )
}

export default PowerRanking
