import { useState } from 'react'
import { upsertJornadaLink } from '../../services/jornada_link.service.js'

import './JornadaLinkModal.css'
import { Button, Modal } from '../ui'

function JornadaLinkModal({ seasonId, jornada, existingUrl, onClose, onSaved }) {
  const [url, setUrl] = useState(existingUrl || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()

    if (!url.trim()) {
      setError('El enlace es obligatorio')
      return
    }

    try {
      setLoading(true)
      setError('')

      const saved = await upsertJornadaLink(seasonId, jornada.date, url.trim())

      onSaved(saved)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar el enlace')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={existingUrl ? 'Editar enlace' : 'Agregar enlace'}
      eyebrow={`Fotos · ${jornada.name}`}
      onSubmit={handleSubmit}
      error={error}
      busy={loading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Guardando...' : 'Guardar'}
          </Button>
        </>
      }
    >
            <label>Enlace (Google Drive u otro)</label>
        <input
          type="url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/..."
          autoFocus
        />
    </Modal>
  )
}

export default JornadaLinkModal
