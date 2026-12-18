import { useState } from 'react'
import { createField, updateField } from '../../services/field.service.js'

import './FieldFormModal.css'
import { Button, Modal } from '../ui'

function FieldFormModal({ branchId, field, onClose, onSaved }) {
  const isEditing = !!field
  const [name, setName] = useState(field?.name || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) {
      setError('El nombre de la cancha es obligatorio')
      return
    }

    try {
      setLoading(true)
      setError('')

      const saved = isEditing
        ? await updateField(field.id, { name: name.trim() })
        : await createField(branchId, { name: name.trim() })

      onSaved(saved)
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar la cancha')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={isEditing ? 'Editar cancha' : 'Nueva cancha'}
      eyebrow={'Sedes'}
      onSubmit={handleSubmit}
      error={error}
      busy={loading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            {loading ? 'Guardando...' : isEditing ? 'Guardar' : 'Crear'}
          </Button>
        </>
      }
    >
      <label>Nombre</label>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Ej. Campo 1"
      />
    </Modal>
  )
}

export default FieldFormModal
