import type { CSSProperties } from 'react'
import { Button, Toggle } from '../ui'
import { isTooLightForPaper, isValidHex } from '../../utils/colorMath'
import './AttendanceMatchCard.css'

// Rediseño 2027 · Asistencia de un partido (maqueta "AdminAsistencia"):
// una columna por equipo con su color arriba, presentes/total, barra de
// avance y un renglón por jugador. El dorsal hueco se rellena cuando el
// jugador está presente; los ausentes se ven apagados. Tocar el renglón o
// el interruptor cambia la asistencia (se guarda al instante).

function teamColor(team) {
  if (!isValidHex(team?.primary_color)) return 'var(--ink)'
  return isTooLightForPaper(team.primary_color) ? 'var(--ink)' : team.primary_color
}

function AttendanceRoster({ match, team, players, attendanceForMatch, savingKey, onToggle, onMarkAll }) {
  const color = teamColor(team)
  const presentCount = players.filter(p => attendanceForMatch[p.id]?.present === true).length
  const pct = players.length ? Math.round((presentCount / players.length) * 100) : 0
  const allPresent = players.length > 0 && presentCount === players.length

  return (
    <section className="att-team" style={{ '--team-c': color } as CSSProperties} aria-label={team.name}>
      <div className="att-team-head">
        <h2 className="att-team-name">{team.name}</h2>
        <span className="att-team-count">{presentCount}<span>/{players.length}</span></span>
      </div>
      <div className="att-bar" aria-hidden="true"><div className="att-bar-fill" style={{ width: `${pct}%` }} /></div>

      {players.length === 0 ? (
        <p className="att-empty">Sin jugadores activos</p>
      ) : (
        players.map((player, i) => {
          const row = attendanceForMatch[player.id]
          const isPresent = row?.present === true
          const isAbsent = row?.present === false
          const isSaving = savingKey === `${match.id}_${player.id}`
          const toggle = () => { if (!isSaving) onToggle(match, player, team.id, !isPresent) }

          return (
            <div
              key={player.id}
              className={`att-row ${isPresent ? 'is-in' : ''} ${isAbsent ? 'is-out' : ''} ${isSaving ? 'is-saving' : ''}`}
              style={{ '--i': Math.min(i, 14) } as CSSProperties}
              onClick={toggle}
            >
              <span className="att-num adm-hollow" aria-hidden="true">{player.number ?? '–'}</span>
              <span className="att-player">
                <b>{player.name}</b>
                <span>{isAbsent ? 'Ausente' : isPresent ? (player.position || 'Presente') : 'Sin marcar'}</span>
              </span>
              <span onClick={e => e.stopPropagation()}>
                <Toggle
                  checked={isPresent}
                  onChange={toggle}
                  ariaLabel={`Presente: ${player.name}`}
                  color={color}
                  disabled={isSaving}
                />
              </span>
            </div>
          )
        })
      )}

      {players.length > 0 && (
        <Button variant="ghost" block className="att-all" disabled={allPresent} onClick={() => onMarkAll(match, team, players)}>
          {allPresent ? 'Todos presentes' : 'Marcar a todos presentes'}
        </Button>
      )}
    </section>
  )
}

function AttendanceMatchCard({ match, localPlayers, visitPlayers, teamsLoaded, attendanceForMatch, savingKey, onToggle, onMarkAll }) {
  if (!teamsLoaded) return <p className="att-empty">Cargando roster…</p>

  return (
    <div className="att-columns" key={match.id}>
      <AttendanceRoster
        match={match}
        team={match.local_team}
        players={localPlayers}
        attendanceForMatch={attendanceForMatch}
        savingKey={savingKey}
        onToggle={onToggle}
        onMarkAll={onMarkAll}
      />
      <AttendanceRoster
        match={match}
        team={match.visit_team}
        players={visitPlayers}
        attendanceForMatch={attendanceForMatch}
        savingKey={savingKey}
        onToggle={onToggle}
        onMarkAll={onMarkAll}
      />
    </div>
  )
}

export default AttendanceMatchCard
