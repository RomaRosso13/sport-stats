import type { CSSProperties } from 'react'
import RowMenu from './RowMenu'
import { Button, SectionHeader } from '../ui'
import { sortPlayersByNumber } from '../../utils/sortPlayers'
import './PlayerRosterManager.css'

// Rediseño 2027 · Roster de un equipo (maqueta "AdminEquipos"): dorsal grande
// en el color del equipo ("00" hueco si aún no tiene número), nombre,
// posición y el menú "⋯" con editar / activar / eliminar.

function hasNumber(player) {
  return player.number !== null && player.number !== undefined && String(player.number).trim() !== ''
}

function PlayerRosterManager({ team, onAddPlayer, onEditPlayer, onToggleActive, onDeletePlayer, onAddCategory = null }) {
  const players = sortPlayersByNumber(team.Player || [])

  const missing = players.filter(p => p.active && !hasNumber(p)).length

  return (
    <section className="roster-manager">
      <SectionHeader
        title="Roster"
        eyebrow={`${players.filter(p => p.active).length} activos`}
        action={
          <div className="section-header-actions">
            {onAddCategory && <Button variant="ghost" size="sm" onClick={onAddCategory}>Agregar a otra categoría</Button>}
            <Button size="sm" onClick={onAddPlayer}>+ Jugador</Button>
          </div>
        }
      />

      {missing > 0 && (
        <p className="roster-warning" role="status">
          {missing} jugador{missing === 1 ? '' : 'es'} sin número: no aparecerá{missing === 1 ? '' : 'n'} bien en la captura hasta que lo tenga{missing === 1 ? '' : 'n'}.
        </p>
      )}

      {players.length === 0 ? (
        <p className="empty-state">Este equipo aún no tiene jugadores</p>
      ) : (
        <div className="roster-list">
          {players.map((player, i) => (
            <div key={player.id} className={`roster-row ${player.active ? '' : 'inactive'}`} style={{ '--i': Math.min(i, 16) } as CSSProperties}>
              <span className={`roster-number ${hasNumber(player) ? '' : 'is-none'}`}>{hasNumber(player) ? player.number : '00'}</span>
              <span className="roster-who">
                <b className="roster-name">{player.name}</b>
                <span className="roster-note">{!player.active ? 'Inactivo' : hasNumber(player) ? 'Activo' : 'Falta número'}</span>
              </span>
              {player.position ? <span className="roster-position">{player.position}</span> : <span />}
              <RowMenu
                label={`Opciones de ${player.name}`}
                items={[
                  { label: 'Editar', onSelect: () => onEditPlayer(player) },
                  { label: player.active ? 'Desactivar' : 'Activar', onSelect: () => onToggleActive(player) },
                  { label: 'Eliminar', danger: true, onSelect: () => onDeletePlayer(player) }
                ]}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default PlayerRosterManager
