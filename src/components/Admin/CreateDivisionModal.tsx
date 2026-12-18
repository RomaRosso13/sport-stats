import { useState } from 'react'
import { createDivision } from '../../services/division.service.js'

import './CreateCategoryModal.css'
import { Button, Modal } from '../ui'

function CreateDivisionModal({ categoryId, onClose, onCreated }) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return

    try {
      setLoading(true)
      const newDivision = await createDivision(categoryId, name)
      onCreated(newDivision)
      onClose()
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      onClose={onClose}
      title="Nueva División"
      eyebrow={'Gestor de temporada'}
      onSubmit={handleSubmit}
      busy={loading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            Crear
          </Button>
        </>
      }
    >
      <label>Nombre</label>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Ej. A / B / Norte"
      />
    </Modal>
  )
}

export default CreateDivisionModal
