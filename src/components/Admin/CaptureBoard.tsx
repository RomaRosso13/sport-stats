import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Segmented, Stepper } from '../ui'
import { applyMatchChange, MATCH_STATUSES, statusClass } from '../../utils/matchResultChange'
import type { MatchStatus, ResultField } from '../../utils/matchResultChange'
import { isTooLightForPaper, isValidHex } from '../../utils/colorMath'
import './CaptureBoard.css'

// Rediseño 2027 · Capturar resultados en escritorio (maqueta "AdminCaptura"):
// a la izquierda los partidos de la jornada con su estado; a la derecha el
// partido elegido con el marcador grande, el estado y sus estadísticas.

type Team = { id: number | string; name: string; primary_color?: string | null }
type CaptureMatch = {
  id: number | string
  status?: string | null
  hour?: string | null
  local_team: Team
  visit_team: Team
  local_score?: number | null
  away_score?: number | null
  field?: { name?: string | null } | null
  branch?: { name?: string | null } | null
}

type Props = {
  matches: CaptureMatch[]
  onChange: (match: CaptureMatch) => void
  isReferee: boolean
  renderStats?: (match: CaptureMatch) => ReactNode
}

const STATE_LABEL = { Pendiente: 'PENDIENTE', 'Por aprobar': 'POR APROBAR', Terminado: 'FINAL' }

function barColor(team: Team) {
  if (!isValidHex(team.primary_color ?? undefined)) return 'var(--ink)'
  return isTooLightForPaper(team.primary_color as string) ? 'var(--ink)' : (team.primary_color as string)
}

function meta(match: CaptureMatch) {
  return [match.field?.name || match.branch?.name, match.hour?.slice(0, 5)].filter(Boolean).join(' · ')
}

function CaptureBoard({ matches, onChange, isReferee, renderStats }: Props) {
  const [selectedId, setSelectedId] = useState(matches[0]?.id)

  if (!matches.length) return <p className="empty-state">No hay partidos en esta jornada</p>

  const match = matches.find(m => m.id === selectedId) || matches[0]
  const isFinished = match.status === 'Terminado'
  const update = (field: ResultField, value: number | string) => onChange(applyMatchChange(match, field, value, isReferee))

  const score = (key: 'local_score' | 'away_score', team: Team) => (
    <Stepper
      size="lg"
      label={`puntos de ${team.name}`}
      value={Number(match[key] ?? 0)}
      onChange={v => update(key, v)}
      disabled={isFinished}
      className="cb-stepper"
    />
  )

  return (
    <div className="cb">
      <nav className="cb-list" aria-label="Partidos de la jornada">
        {matches.map((m, i) => {
          const cls = statusClass(m.status)
          const isCurrent = m.id === match.id
          return (
            <button
              key={m.id}
              type="button"
              className={`cb-item is-${cls} ${isCurrent ? 'is-current' : ''}`}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => setSelectedId(m.id)}
              style={{ '--i': Math.min(i, 12) } as CSSProperties}
            >
              <span className="cb-dot" aria-hidden="true" />
              <span className="cb-item-text">
                <b>{m.local_team.name} vs {m.visit_team.name}</b>
                <span>{meta(m) || 'Sin horario'}</span>
              </span>
              <span className="cb-item-state">{STATE_LABEL[m.status] || m.status}</span>
            </button>
          )
        })}
      </nav>

      <section className="cb-board" aria-label={`${match.local_team.name} contra ${match.visit_team.name}`}>
        <div className="cb-top">
          {isReferee ? (
            <span className="cb-referee">Estado: <b>{match.status}</b>{!isFinished && ' · un administrador debe aprobar el resultado'}</span>
          ) : (
            <Segmented
              label="Estado del partido"
              options={MATCH_STATUSES}
              value={match.status as MatchStatus}
              onChange={value => update('status', value)}
            />
          )}
          <span className="cb-meta">{meta(match)}</span>
        </div>

        <div key={match.id} className="cb-score">
          <div className="cb-team">
            <span className="cb-bar" style={{ background: barColor(match.local_team) }} aria-hidden="true" />
            <span className="cb-name">{match.local_team.name}</span>
          </div>
          <div className="cb-points">
            {score('local_score', match.local_team)}
            <span className="cb-dash" aria-hidden="true">–</span>
            {score('away_score', match.visit_team)}
          </div>
          <div className="cb-team is-away">
            <span className="cb-name">{match.visit_team.name}</span>
            <span className="cb-bar" style={{ background: barColor(match.visit_team) }} aria-hidden="true" />
          </div>
        </div>
        {isFinished && !isReferee && <p className="cb-hint">Cambia el estado a "Pendiente" para editar el marcador.</p>}

        {renderStats && (
          <>
            <h2 className="cb-h2">Estadísticas individuales</h2>
            {renderStats(match)}
          </>
        )}
      </section>
    </div>
  )
}

export default CaptureBoard
