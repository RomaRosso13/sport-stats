import { useId, useState } from 'react'
import { createSeason, updateSeason } from '../../services/season.service'
import { copySeason, updateSeasonCircuit } from '../../services/history.service'

import './CreateSeasonModal.css'
import { Button, Modal } from '../ui'

// Mejoras · A8: la temporada lleva su circuito (ej. "Sabatino") para que la
// Historia agrupe T27 → T28 del mismo circuito, y al crearla se pueden
// copiar categorías, divisiones, equipos y rosters de otra temporada (ya
// ligados entre sí para el historial).

type Season = { id: number; name: string; active: boolean; circuit?: string | null; created_at?: string | null }

function CreateSeasonModal({ leagueId, season, seasons = [], onClose, onCreated, onSaved }: {
  leagueId: number | string
  season: Season | null
  seasons?: Season[]
  onClose: () => void
  onCreated: (s: Season) => void
  onSaved: (s: Season) => void
}) {
  const isEditing = !!season
  const listId = useId()
  const [name, setName] = useState(season?.name || '')
  const [circuit, setCircuit] = useState(season?.circuit || '')
  const [copyFrom, setCopyFrom] = useState('')
  const [copyPlayers, setCopyPlayers] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ title: string; text: string } | null>(null)

  const circuits = [...new Set(seasons.map(s => (s.circuit || '').trim()).filter(Boolean))]
  const others = seasons.filter(s => s.id !== season?.id)

  function pickSource(id: string) {
    setCopyFrom(id)
    const src = seasons.find(s => String(s.id) === id)
    if (src?.circuit && !circuit.trim()) setCircuit(src.circuit)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return

    try {
      setLoading(true)
      setError('')

      if (isEditing) {
        let saved = await updateSeason(season.id, name.trim())
        if ((season.circuit || '') !== circuit.trim()) saved = await updateSeasonCircuit(season.id, circuit)
        onSaved(saved)
      } else if (copyFrom) {
        onCreated(await copySeason(copyFrom, name.trim(), circuit.trim(), copyPlayers))
        setDone({ title: `${name.trim()} está lista`, text: 'Se copiaron las categorías y equipos de la temporada anterior.' })
        return
      } else {
        let created = await createSeason(leagueId, name.trim())
        if (circuit.trim()) created = await updateSeasonCircuit(created.id, circuit)
        onCreated(created)
        setDone({ title: `${name.trim()} está lista`, text: 'Ahora agrega sus categorías.' })
        return
      }
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar la temporada')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={isEditing ? 'Editar temporada' : 'Nueva temporada'}
      eyebrow={'Gestor de temporada'}
      onSubmit={handleSubmit}
      error={error}
      busy={loading}
      success={done}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading || !name.trim()}>
            {loading ? 'Guardando...' : isEditing ? 'Guardar' : copyFrom ? 'Crear y copiar' : 'Crear'}
          </Button>
        </>
      }
    >
      <label>
        Nombre
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Temporada 28 Sabatino" autoFocus />
      </label>

      <label>
        Circuito <span className="csm-hint">(opcional)</span>
        <input value={circuit} onChange={e => setCircuit(e.target.value)} placeholder="Ej. Sabatino, Martes Estelar" list={`${listId}-circuits`} />
        <datalist id={`${listId}-circuits`}>
          {circuits.map(c => <option key={c} value={c} />)}
        </datalist>
        <span className="csm-help">Agrupa las temporadas de un mismo día o torneo en la Historia.</span>
      </label>

      {!isEditing && others.length > 0 && (
        <>
          <label>
            Empezar con los equipos de
            <select value={copyFrom} onChange={e => pickSource(e.target.value)}>
              <option value="">Nada, empezar vacía</option>
              {others.map(s => (
                <option key={s.id} value={s.id}>{s.name}{s.circuit ? ` · ${s.circuit}` : ''}</option>
              ))}
            </select>
            <span className="csm-help">Copia categorías, divisiones y equipos activos. El historial de cada equipo continúa.</span>
          </label>
          {copyFrom && (
            <label className="csm-check">
              <input type="checkbox" checked={copyPlayers} onChange={e => setCopyPlayers(e.target.checked)} />
              <span>Copiar también los rosters (jugadores activos)</span>
            </label>
          )}
        </>
      )}
    </Modal>
  )
}

export default CreateSeasonModal
