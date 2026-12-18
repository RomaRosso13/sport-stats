import { useState } from 'react'
import type { CSSProperties } from 'react'
import { createPlayer } from '../../services/player.service.js'
import { STAT_KEYS } from '../../constants/statFields'
import { isTooLightForPaper, isValidHex } from '../../utils/colorMath'
import './MatchStatsGrid.css'

// Rediseño 2027 · Estadísticas individuales (maqueta "AdminCaptura"):
// una tabla por equipo, un renglón por jugador y − valor + por estadística.
//
// El valor mostrado = lo ya guardado del partido + el borrador. "+" suma
// al borrador; "−" resta primero del borrador y, si ya no queda borrador,
// un admin puede restar de lo guardado (se guarda al instante, igual que
// antes en el panel de estadísticas).

type Player = { id: number; name: string; number?: number | string | null }
type Team = { id: number; name: string; primary_color?: string | null }
type DraftEntry = { id: string; playerId: number; teamId: number; statKey: string; amount: number }
type SavedRow = { id: number; player_id: number; team_id: number; [stat: string]: number }

type GridProps = {
  match: { id: number; local_team: Team; visit_team: Team }
  localPlayers?: Player[]
  visitPlayers?: Player[]
  entries?: DraftEntry[]
  savedStats?: SavedRow[]
  statLabels: Record<string, string>
  /** Mejoras · C1 — estadísticas que usa la liga. */
  statKeys?: string[]
  onAddEntry: (matchId: number, entry: Omit<DraftEntry, 'id'> & { playerName: string; playerNumber: number | string | null; teamLabel: string }) => void
  onRemoveEntry: (matchId: number, entryId: string) => void
  onPlayerCreated: (player: Player & { team_id: number }) => void
  canManageSavedStats?: boolean
  onUpdateSavedStat: (rowId: number, statKey: string, amount: number) => void
  disabled?: boolean
}

function teamColor(team: Team) {
  if (!isValidHex(team.primary_color ?? undefined)) return 'var(--ink)'
  return isTooLightForPaper(team.primary_color as string) ? 'var(--ink)' : (team.primary_color as string)
}

function NewPlayerRow({ team, onCreated }: { team: Team; onCreated: (p) => void }) {
  const [open, setOpen] = useState(false)
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate() {
    if (!number.trim()) { setError('El número es obligatorio'); return }
    try {
      setSaving(true)
      setError('')
      const created = await createPlayer(team.id, {
        name: name.trim() || `Jugador #${number.trim()}`,
        number: number.trim(),
        position: '',
        imageUrl: ''
      })
      onCreated(created)
      setNumber('')
      setName('')
      setOpen(false)
    } catch (err) {
      console.error(err)
      setError('No se pudo crear al jugador')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="msg-add" onClick={() => setOpen(true)}>
        + Jugador nuevo en {team.name}
      </button>
    )
  }

  return (
    <div className="msg-new">
      <input className="fs-input msg-new-num" inputMode="numeric" placeholder="#" aria-label="Número" value={number} onChange={e => setNumber(e.target.value)} />
      <input className="fs-input" placeholder="Nombre (opcional)" aria-label="Nombre" value={name} onChange={e => setName(e.target.value)} />
      <button type="button" className="fs-btn fs-btn--sm" onClick={handleCreate} disabled={saving}>{saving ? 'Agregando…' : 'Agregar'}</button>
      <button type="button" className="fs-btn fs-btn--ghost fs-btn--sm" onClick={() => setOpen(false)}>Cancelar</button>
      {error && <p className="msg-error" role="alert">{error}</p>}
    </div>
  )
}

function TeamTable({ matchId, team, teamLabel, players, entries, saved, statLabels, statKeys, onAddEntry, onRemoveEntry, onPlayerCreated, canManageSavedStats, onUpdateSavedStat, disabled }) {
  const color = teamColor(team)

  function cell(player: Player, statKey: string) {
    const draft = entries.find(e => String(e.playerId) === String(player.id) && e.statKey === statKey)
    const savedRow = saved.find(r => String(r.player_id) === String(player.id))
    const savedValue = savedRow?.[statKey] || 0
    const draftValue = draft?.amount || 0
    const value = savedValue + draftValue
    const canDec = !disabled && (draftValue > 0 || (canManageSavedStats && savedValue > 0))
    const statName = statLabels[statKey]

    const inc = () => onAddEntry(matchId, {
      playerId: player.id,
      playerName: player.name,
      playerNumber: player.number ?? null,
      teamId: team.id,
      teamLabel,
      statKey,
      amount: 1
    })

    const dec = () => {
      if (draft && draftValue > 0) {
        if (draftValue === 1) onRemoveEntry(matchId, draft.id)
        else onAddEntry(matchId, { playerId: player.id, playerName: player.name, playerNumber: player.number ?? null, teamId: team.id, teamLabel, statKey, amount: -1 })
        return
      }
      if (savedRow && savedValue > 0) onUpdateSavedStat(savedRow.id, statKey, savedValue - 1)
    }

    return (
      <td key={statKey}>
        <span className="msg-cell">
          <button type="button" className="msg-mini" onClick={dec} disabled={!canDec} aria-label={`Restar ${statName} a ${player.name}`}>−</button>
          <b className={`msg-val ${value ? 'has-value' : ''} ${draftValue ? 'is-draft' : ''}`} key={value}>{value}</b>
          <button type="button" className="msg-mini" onClick={inc} disabled={disabled} aria-label={`Sumar ${statName} a ${player.name}`}>+</button>
        </span>
      </td>
    )
  }

  return (
    <div className="msg-team" style={{ '--team-c': color } as CSSProperties}>
      <div className="msg-scroll">
        <table className="msg-table">
          <caption className="msg-caption"><span className="msg-bar" aria-hidden="true" />{team.name}</caption>
          <thead>
            <tr>
              <th scope="col">Jugador</th>
              {statKeys.map(key => <th key={key} scope="col">{statLabels[key]}</th>)}
            </tr>
          </thead>
          <tbody>
            {players.length === 0 && (
              <tr><td colSpan={statKeys.length + 1} className="msg-empty">Sin jugadores activos</td></tr>
            )}
            {players.map((player, i) => (
              <tr key={player.id} style={{ '--i': Math.min(i, 14) } as CSSProperties}>
                <th scope="row">
                  <span className="msg-player">
                    <span className="msg-num">{player.number ?? '–'}</span>
                    <span className="msg-name">{player.name}</span>
                  </span>
                </th>
                {statKeys.map(key => cell(player, key))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!disabled && <NewPlayerRow team={team} onCreated={onPlayerCreated} />}
    </div>
  )
}

function MatchStatsGrid({
  match,
  localPlayers = [],
  visitPlayers = [],
  entries = [],
  savedStats = [],
  statLabels,
  statKeys = STAT_KEYS,
  onAddEntry,
  onRemoveEntry,
  onPlayerCreated,
  canManageSavedStats = false,
  onUpdateSavedStat,
  disabled = false
}: GridProps) {
  const common = { matchId: match.id, statLabels, statKeys, onAddEntry, onRemoveEntry, onPlayerCreated, canManageSavedStats, onUpdateSavedStat, disabled }
  const forTeam = (team: Team) => ({
    entries: entries.filter(e => String(e.teamId) === String(team.id)),
    saved: savedStats.filter(r => String(r.team_id) === String(team.id))
  })

  return (
    <div className="msg">
      <TeamTable {...common} team={match.local_team} teamLabel="Local" players={localPlayers} {...forTeam(match.local_team)} />
      <TeamTable {...common} team={match.visit_team} teamLabel="Visitante" players={visitPlayers} {...forTeam(match.visit_team)} />
    </div>
  )
}

export default MatchStatsGrid
