import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { parseLocalDate } from '../../utils/parseLocalDate'
import { JORNADA_STATE_COLOR } from '../../utils/jornadaStatus'
import type { JornadaState } from '../../utils/jornadaStatus'
import './JornadaCard.css'

type JornadaRowProps = {
  jornada: { id: string; name: string; date?: string | null }
  number: number
  total: number
  done: number
  state: JornadaState
  to: string
  onEdit: (j) => void
  onDelete: (j) => void
  /** Mejoras · B3 */
  onPostpone?: (j) => void
  onMoveUp: (j) => void
  onMoveDown: (j) => void
  canMoveUp: boolean
  canMoveDown: boolean
  index?: number
}

function formatDate(dateStr?: string | null) {
  const date = parseLocalDate(dateStr)
  if (!date) return 'Sin fecha'
  const text = date.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Rediseño 2027 · Renglón de jornada (maqueta "AdminJornadas"): número
// hueco gigante, fecha, resultados capturados, estado y una barra de
// avance pegada a la línea de abajo. El número y la fecha llevan a la
// captura; editar, borrar y reordenar quedan a la derecha.
function JornadaCard({ jornada, number, total, done, state, to, onEdit, onDelete, onPostpone, onMoveUp, onMoveDown, canMoveUp, canMoveDown, index = 0 }: JornadaRowProps) {
  const pct = total ? Math.round((done / total) * 100) : 0
  const isNow = state === 'EN CURSO'

  return (
    <div
      className={`jr ${isNow ? 'is-now' : ''}`}
      style={{ '--i': Math.min(index, 12), '--state-c': JORNADA_STATE_COLOR[state] } as CSSProperties}
    >
      <Link to={to} className="jr-main">
        <span className="jr-num adm-hollow" aria-hidden="true">{number}</span>
        <span className="jr-text">
          <b className="jr-date">{formatDate(jornada.date)}</b>
          <span className="jr-info">
            {jornada.name} · {total === 0 ? 'Sin partidos aún' : `${total} partido${total === 1 ? '' : 's'}`}
          </span>
        </span>
      </Link>

      <span className="jr-results">
        <b>{done}</b><span>/{total} resultados</span>
      </span>
      <span className={`jr-state adm-state ${isNow ? 'is-live' : ''}`}>{state}</span>

      <div className="jr-actions">
        <button type="button" className="jr-btn" onClick={() => onEdit(jornada)}>Editar</button>
        {onPostpone && <button type="button" className="jr-btn" onClick={() => onPostpone(jornada)}>Posponer</button>}
        <button type="button" className="jr-btn is-danger" onClick={() => onDelete(jornada)}>Eliminar</button>
        <button
          type="button"
          className="jr-icon"
          disabled={!canMoveUp}
          onClick={() => onMoveUp(jornada)}
          aria-label={`Mover ${jornada.name} hacia arriba`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
        </button>
        <button
          type="button"
          className="jr-icon"
          disabled={!canMoveDown}
          onClick={() => onMoveDown(jornada)}
          aria-label={`Mover ${jornada.name} hacia abajo`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>

      <span className="jr-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
    </div>
  )
}

export default JornadaCard
