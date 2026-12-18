import { useState } from 'react'
import { createCategory, updateCategory } from '../../services/category.service.js'

import './CreateCategoryModal.css'

function CreateCategoyModal({ seasonId, category, onClose, onCreated, onSaved }) {
  const isEditing = !!category
  const [name, setName] = useState(category?.type || '')
  // Mejoras · C2 — cuántos clasifican a playoffs (vacío = no se calcula)
  const [spots, setSpots] = useState(category?.playoff_spots ? String(category.playoff_spots) : '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return

    try {
      setLoading(true)
      setError('')

      const n = Number(spots)
      const extra = spots.trim() && n >= 1 && n <= 32 ? { playoff_spots: Math.round(n) } : { playoff_spots: null }
      let saved
      try {
        saved = isEditing
          ? await updateCategory(category.id, name.trim(), extra)
          : await createCategory(seasonId, name.trim(), extra)
      } catch (err) {
        // Sin el script de C2 la columna no existe: se guarda solo el nombre.
        if (!String(err?.message || '').includes('playoff_spots')) throw err
        saved = isEditing ? await updateCategory(category.id, name.trim()) : await createCategory(seasonId, name.trim())
      }

      if (isEditing) {
        onSaved(saved)
      } else {
        onCreated(saved)
      }
      onClose()
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar la categoría')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h3>{isEditing ? 'Editar categoría' : 'Nueva Categoría'}</h3>

        <form onSubmit={handleSubmit}>
          <label>Nombre</label>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Ej. Mixto / Femenil"
          />

          <label htmlFor="cat-spots">Clasifican a playoffs</label>
          <input
            id="cat-spots"
            type="number"
            inputMode="numeric"
            min={1}
            max={32}
            value={spots}
            onChange={e => setSpots(e.target.value)}
            placeholder="Ej. 4 (por división si hay divisiones)"
          />
          <p className="ccm-hint">Con este número el sitio calcula quién ya clasificó, quién está eliminado y qué necesita cada equipo. Déjalo vacío para no mostrarlo.</p>

          {error && <p className="modal-error">{error}</p>}

          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" disabled={loading}>
              {loading ? 'Guardando...' : isEditing ? 'Guardar' : 'Crear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CreateCategoyModal
