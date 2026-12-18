import { useState } from 'react'
import type { CSSProperties } from 'react'
import { getContrastText, isValidHex } from '../../utils/colorMath'

// Modo cancha unificado: pestañas "Estadísticas" y "Asistencia" con el mismo
// estilo oscuro y botones grandes. Todo se guarda al instante (lo hace
// FieldModeMatch con bump_stat y setAttendance).

import { orderByAttendance } from '../../utils/fieldRoster'
import type { FieldPlayer, FieldTeam, StatKey, StatRow } from '../../utils/fieldRoster'

function teamVars(team: FieldTeam) {
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : '#3A3A42'
  return { '--team-bg': bg, '--team-fg': getContrastText(bg) } as CSSProperties
}

export function TeamSwitch({ teams, value, onChange, counts }: {
  teams: [FieldTeam, FieldTeam]
  value: 0 | 1
  onChange: (v: 0 | 1) => void
  counts?: [string, string]
}) {
  return (
    <div className="fr-teams" role="group" aria-label="Equipo">
      {teams.map((t, i) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={value === i}
          className={`fr-team${value === i ? ' is-on' : ''}`}
          style={teamVars(t)}
          onClick={() => onChange(i as 0 | 1)}
        >
          <span className="fr-team-name">{t.name}</span>
          {counts && <span className="fr-team-count">{counts[i]}</span>}
        </button>
      ))}
    </div>
  )
}

export function FieldStatsPanel({ teams, playersFor, stats, attendance, labels, short, statKeys, busyKey, disabled, onBump }: {
  teams: [FieldTeam, FieldTeam]
  playersFor: (teamId: FieldTeam['id']) => FieldPlayer[]
  stats: Record<string, StatRow | undefined>
  attendance: Record<string, boolean | undefined>
  labels: Record<string, string>
  short: Record<string, string>
  statKeys: StatKey[]
  busyKey: string | null
  disabled: boolean
  onBump: (player: FieldPlayer, team: FieldTeam, stat: StatKey, delta: 1 | -1) => void
}) {
  const [side, setSide] = useState<0 | 1>(0)
  const [stat, setStat] = useState<StatKey>(statKeys[0])
  const team = teams[side]
  const players = orderByAttendance(playersFor(team.id), attendance)

  return (
    <div className="fr">
      <div className="fr-stats" role="group" aria-label="¿Qué pasó?">
        {statKeys.map(key => (
          <button
            key={key}
            type="button"
            aria-pressed={stat === key}
            className={stat === key ? 'is-on' : ''}
            onClick={() => setStat(key)}
          >
            {short[key] || labels[key]}
          </button>
        ))}
      </div>

      <TeamSwitch teams={teams} value={side} onChange={setSide} />

      <p className="fr-help">Toca al jugador para sumar 1 a <b>{labels[stat]}</b>.</p>

      {players.length === 0 && <p className="fr-empty">Sin jugadores activos en {team.name}</p>}

      <ul className="fr-list" style={teamVars(team)}>
        {players.map(p => {
          const row = stats[p.id] || {}
          const value = row[stat] || 0
          const busy = busyKey === `${p.id}:${stat}`
          const absent = attendance[p.id] === false
          return (
            <li key={p.id} className={`fr-row${absent ? ' is-absent' : ''}${busy ? ' is-busy' : ''}`}>
              <button
                type="button"
                className="fr-main"
                disabled={disabled || busy}
                onClick={() => onBump(p, team, stat, 1)}
                aria-label={`Sumar ${labels[stat]} a ${p.name}. Lleva ${value}.`}
              >
                <span className="fr-num">{p.number ?? '–'}</span>
                <span className="fr-who">
                  <b>{p.name}</b>
                  <span className="fr-line">
                    {statKeys.filter(k => row[k]).map(k => `${short[k] || labels[k]} ${row[k]}`).join(' · ') || (absent ? 'Ausente' : 'Sin estadísticas')}
                  </span>
                </span>
                <span className={`fr-val${value ? ' has-value' : ''}`} key={value}>{value}</span>
              </button>
              <button
                type="button"
                className="fr-minus"
                disabled={disabled || busy || value === 0}
                onClick={() => onBump(p, team, stat, -1)}
                aria-label={`Restar ${labels[stat]} a ${p.name}`}
              >
                −
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function FieldAttendancePanel({ teams, playersFor, attendance, busyKey, onSet, onMarkAll, flagFor }: {
  teams: [FieldTeam, FieldTeam]
  /** Mejoras · B7 — "No elegible · …" en playoffs */
  flagFor?: (playerId: FieldPlayer['id'], teamId: FieldTeam['id']) => string | null
  playersFor: (teamId: FieldTeam['id']) => FieldPlayer[]
  attendance: Record<string, boolean | undefined>
  busyKey: string | null
  onSet: (player: FieldPlayer, team: FieldTeam, present: boolean) => void
  onMarkAll: (team: FieldTeam, players: FieldPlayer[]) => void
}) {
  const [side, setSide] = useState<0 | 1>(0)
  const team = teams[side]
  const players = [...playersFor(team.id)].sort((a, b) => Number(a.number ?? 999) - Number(b.number ?? 999))
  const countFor = (t: FieldTeam) => {
    const list = playersFor(t.id)
    return `${list.filter(p => attendance[p.id] === true).length}/${list.length}`
  }
  const allPresent = players.length > 0 && players.every(p => attendance[p.id] === true)

  return (
    <div className="fr">
      <TeamSwitch teams={teams} value={side} onChange={setSide} counts={[countFor(teams[0]), countFor(teams[1])]} />

      {players.length === 0 ? (
        <p className="fr-empty">Sin jugadores activos en {team.name}</p>
      ) : (
        <button type="button" className="fr-all" disabled={allPresent || busyKey === 'all'} onClick={() => onMarkAll(team, players)}>
          {allPresent ? '✓ Todos presentes' : `Marcar a todos presentes (${players.length})`}
        </button>
      )}

      <ul className="fr-list" style={teamVars(team)}>
        {players.map(p => {
          const present = attendance[p.id] === true
          const absent = attendance[p.id] === false
          const busy = busyKey === `${p.id}:att`
          return (
            <li key={p.id} className={`fr-row${absent ? ' is-absent' : ''}${busy ? ' is-busy' : ''}`}>
              <button
                type="button"
                className="fr-main"
                aria-pressed={present}
                disabled={busy}
                onClick={() => onSet(p, team, !present)}
              >
                <span className={`fr-num${present ? ' is-in' : ''}`}>{p.number ?? '–'}</span>
                <span className="fr-who">
                  <b>{p.name}</b>
                  <span className="fr-line">{present ? 'Presente' : absent ? 'Ausente' : 'Sin marcar'}</span>
                  {flagFor?.(p.id, team.id) && <span className="elg-flag">{flagFor(p.id, team.id)}</span>}
                </span>
                <span className={`fr-check${present ? ' is-in' : ''}`} aria-hidden="true">{present ? '✓' : ''}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
