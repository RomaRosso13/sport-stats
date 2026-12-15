import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { applyMatchChange, statusClass } from '../../utils/matchResultChange'
import type { ResultField } from '../../utils/matchResultChange'
import { getContrastText, isValidHex } from '../../utils/colorMath'
import './FieldModeMatch.css'

// Rediseño 2027 · Modo cancha (maqueta "AdminCapturaMovil"): pantalla
// oscura, un partido a la vez, dos mitades del color de cada equipo con
// botones grandes (TD +6, +1, +2, Safety), deshacer y registro de jugadas.
// Usa el mismo estado y el mismo "Guardar" que la captura de escritorio.

type Team = { id: number | string; name: string; primary_color?: string | null }
type FieldMatch = {
  id: number | string
  status?: string | null
  hour?: string | null
  local_team: Team
  visit_team: Team
  local_score?: number | null
  away_score?: number | null
  field?: { name?: string | null } | null
}

type Props = {
  matches: FieldMatch[]
  onChange: (match: FieldMatch) => void
  isReferee: boolean
  /** Panel de estadísticas del partido (lo arma la página). */
  renderStats?: (match: FieldMatch) => ReactNode
}

type ScoreKey = 'local_score' | 'away_score'
type Play = { key: ScoreKey; points: number; label: string }

const PLAYS = [
  { label: '+1', points: 1, name: 'Extra +1' },
  { label: '+2', points: 2, name: 'Extra +2' },
  { label: 'Safety', points: 2, name: 'Safety' },
]

const STATE_LABEL = { Pendiente: 'POR JUGAR', 'Por aprobar': 'POR APROBAR', Terminado: 'FINAL' }

function sideStyle(team: Team) {
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : '#2A2A30'
  return { '--side-bg': bg, '--side-fg': getContrastText(bg) } as CSSProperties
}

function FieldModeMatch({ matches, onChange, isReferee, renderStats }: Props) {
  const [current, setCurrent] = useState(0)
  const [statsOpen, setStatsOpen] = useState(false)
  // Jugadas capturadas en esta sesión, por partido (para deshacer y el registro).
  const [plays, setPlays] = useState<Record<string, Play[]>>({})
  const [bump, setBump] = useState<{ key: ScoreKey; n: number } | null>(null)

  if (!matches.length) return <p className="empty-state">No hay partidos en esta jornada</p>

  const i = Math.min(current, matches.length - 1)
  const match = matches[i]
  const isFinished = match.status === 'Terminado'
  const matchPlays = plays[match.id] || []

  const update = (field: ResultField, value: number | string) => onChange(applyMatchChange(match, field, value, isReferee))
  const go = (to: number) => { setCurrent(to); setStatsOpen(false) }

  function score(key: ScoreKey, points: number, label: string) {
    const value = Number(match[key] ?? 0)
    update(key, Math.max(0, value + points))
    setPlays(prev => ({ ...prev, [match.id]: [...(prev[match.id] || []), { key, points, label }] }))
    setBump(prev => ({ key, n: (prev?.n || 0) + 1 }))
  }

  function undo() {
    const last = matchPlays[matchPlays.length - 1]
    if (!last) return
    const value = Number(match[last.key] ?? 0)
    update(last.key, Math.max(0, value - last.points))
    setPlays(prev => ({ ...prev, [match.id]: matchPlays.slice(0, -1) }))
  }

  function finish() {
    // Un referi deja el resultado "Por aprobar"; un admin lo cierra.
    update('status', isReferee ? 'Por aprobar' : 'Terminado')
  }

  const side = (key: ScoreKey, team: Team) => {
    const value = Number(match[key] ?? 0)
    const bumped = bump?.key === key
    return (
      <section className="fm-side" style={sideStyle(team)} aria-label={team.name}>
        <span className="fm-name">{team.name}</span>
        <output
          key={bumped ? `${key}-${bump.n}` : key}
          className={`fm-score ${bumped ? 'is-bump' : ''}`}
          aria-live="polite"
          aria-label={`${team.name}: ${value} puntos`}
        >
          {value}
        </output>
        <button type="button" className="fm-big" disabled={isFinished} onClick={() => score(key, 6, 'TD')}>
          TD +6
        </button>
        <div className="fm-small" role="group" aria-label={`Más jugadas de ${team.name}`}>
          {PLAYS.map(p => (
            <button
              key={p.label}
              type="button"
              disabled={isFinished}
              onClick={() => score(key, p.points, p.name)}
              aria-label={`${p.name} para ${team.name}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>
    )
  }

  const teamFor = (key: ScoreKey) => (key === 'local_score' ? match.local_team : match.visit_team)

  return (
    <div className={`fm is-${statusClass(match.status)}`} aria-label="Modo cancha">
      <header className="fm-head">
        <span className="fm-state">
          <span className={`fm-state-dot ${isFinished ? '' : 'fs-live'}`} aria-hidden="true" />
          {STATE_LABEL[match.status] || match.status}
        </span>
        <span className="fm-meta">
          {[match.field?.name, match.hour?.slice(0, 5)].filter(Boolean).join(' · ') || ' '}
        </span>
      </header>

      <nav className="fm-nav" aria-label="Partidos de la jornada">
        <button type="button" className="fm-nav-btn" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Partido anterior">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <div className="fm-dots">
          {matches.map((m, k) => (
            <button
              key={m.id}
              type="button"
              aria-current={k === i ? 'true' : undefined}
              aria-label={`Partido ${k + 1}: ${m.local_team.name} contra ${m.visit_team.name}`}
              className={`fm-dot is-${statusClass(m.status)}`}
              onClick={() => go(k)}
            />
          ))}
        </div>
        <button type="button" className="fm-nav-btn" onClick={() => go(i + 1)} disabled={i === matches.length - 1} aria-label="Partido siguiente">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </nav>

      <div key={match.id} className="fm-board">
        {side('local_score', match.local_team)}
        {side('away_score', match.visit_team)}
      </div>

      <button type="button" className="fm-undo" onClick={undo} disabled={!matchPlays.length || isFinished}>
        ↶ Deshacer última jugada
      </button>

      {matchPlays.length > 0 && (
        <section className="fm-log" aria-label="Jugadas">
          <span className="fm-log-title">Jugadas</span>
          {[...matchPlays].reverse().slice(0, 5).map((p, k) => {
            const team = teamFor(p.key)
            return (
              <div key={matchPlays.length - k} className="fm-ev" style={sideStyle(team)}>
                <span className="fm-ev-dot" aria-hidden="true" />
                <span className="fm-ev-text">{team.name} · {p.label}</span>
                <b>+{p.points}</b>
              </div>
            )
          })}
        </section>
      )}

      {renderStats && (
        <div className="fm-stats">
          <button type="button" className="fm-stats-btn" aria-expanded={statsOpen} onClick={() => setStatsOpen(o => !o)}>
            {statsOpen ? 'Ocultar estadísticas' : 'Estadísticas del partido'}
          </button>
          {statsOpen && <div className="fm-stats-panel">{renderStats(match)}</div>}
        </div>
      )}

      {isFinished ? (
        !isReferee && (
          <button type="button" className="fm-end is-reopen" onClick={() => update('status', 'Pendiente')}>
            Reabrir partido
          </button>
        )
      ) : (
        <button type="button" className="fm-end" onClick={finish}>
          {isReferee ? 'Enviar resultado' : 'Terminar partido'}
        </button>
      )}
      {isReferee && match.status === 'Por aprobar' && (
        <p className="fm-hint">Un administrador debe aprobar el resultado.</p>
      )}
    </div>
  )
}

export default FieldModeMatch
