import { useState } from 'react'
import { createPlayer, updatePlayer } from '../../services/player.service.js'
import { compressImage } from '../../utils/compressImage'
import { uploadImage } from '../../services/storage.service'
import ImageUploadField from './ImageUploadField'

import './TeamFormModal.css'
import { Button, Modal } from '../ui'
import { useUndo } from '../../context/UndoContext'
import { changeSummary } from '../../utils/undoQueue'

function PlayerFormModal({ teamId, player, onClose, onSaved }) {
  const isEditing = !!player
  const undo = useUndo()
  const [name, setName] = useState(player?.name || '')
  const [number, setNumber] = useState(player?.number ?? '')
  const [position, setPosition] = useState(player?.position || '')
  const [photoFile, setPhotoFile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadingLabel, setLoadingLabel] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) {
      setError('El nombre del jugador es obligatorio')
      return
    }

    try {
      setLoading(true)
      setError('')

      let imageUrl = player?.image_url || ''

      if (photoFile) {
        setLoadingLabel('Optimizando imagen...')
        const compressed = await compressImage(photoFile, { maxWidth: 400, maxHeight: 400 })

        setLoadingLabel('Subiendo imagen...')
        imageUrl = await uploadImage(compressed, 'players')
      }

      setLoadingLabel('Guardando...')
      const fields = {
        name: name.trim(),
        number,
        position: position.trim(),
        imageUrl
      }

      const saved = isEditing
        ? await updatePlayer(player.id, { ...fields, active: player.active })
        : await createPlayer(teamId, fields)

      onSaved(saved)
      onClose()
      if (isEditing) {
        // B11: Deshacer vuelve a guardar los datos de antes.
        const before = player
        const detail = changeSummary([
          ['Nombre', before.name, saved.name],
          ['Número', before.number, saved.number],
          ['Posición', before.position, saved.position],
          ['Foto', before.image_url ? 'sí' : 'no', saved.image_url !== before.image_url ? 'nueva' : (before.image_url ? 'sí' : 'no')]
        ])
        if (detail) {
          undo.done({
            title: `${saved.name} actualizado`,
            icon: 'edit',
            detail,
            doneTitle: `Listo, ${before.name} quedó como estaba`,
            revert: async () => {
              const restored = await updatePlayer(before.id, {
                name: before.name,
                number: before.number ?? '',
                position: before.position || '',
                imageUrl: before.image_url || '',
                active: before.active
              })
              onSaved(restored)
            }
          })
        }
      }
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar el jugador')
    } finally {
      setLoading(false)
      setLoadingLabel('')
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={isEditing ? 'Editar jugador' : 'Nuevo jugador'}
      eyebrow={'Roster'}
      onSubmit={handleSubmit}
      error={error}
      busy={loading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? loadingLabel : isEditing ? 'Guardar' : 'Crear'}
          </Button>
        </>
      }
    >
      <label>Nombre</label>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Ej. Juan Pérez"
      />

      <label>Número</label>
      <input
        type="number"
        value={number}
        onChange={e => setNumber(e.target.value)}
        placeholder="Ej. 12"
      />

      <label>Posición</label>
      <input
        value={position}
        onChange={e => setPosition(e.target.value)}
        placeholder="Ej. QB, RB, WR..."
      />

      <ImageUploadField
        label="Foto del jugador"
        currentUrl={player?.image_url}
        onFileSelected={setPhotoFile}
      />
    </Modal>
  )
}

export default PlayerFormModal
