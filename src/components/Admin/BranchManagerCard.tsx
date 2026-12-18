import type { CSSProperties } from 'react'
import RowMenu from './RowMenu'
import './BranchManagerCard.css'

// Rediseño 2027 · Sede como renglón que se despliega (maqueta "AdminSedes"):
// nombre grande y número de canchas; abierta muestra cada cancha dibujada
// como un campito (toca para editar) y el lugar para agregar otra.
function BranchManagerCard({ branch, isOpen, onToggle, onEdit, onDelete, onAddField, onEditField, onDeleteField, index = 0 }) {
  const fields = branch.Field || []
  const panelId = `venue-${branch.id}`

  return (
    <div className={`ve ${isOpen ? 'is-open' : ''}`} style={{ '--i': Math.min(index, 10) } as CSSProperties}>
      <div className="ve-head">
        <button type="button" className="ve-toggle" aria-expanded={isOpen} aria-controls={panelId} onClick={() => onToggle(branch)}>
          <span className="ve-name">{branch.name}</span>
          <span className="ve-info">
            {fields.length} cancha{fields.length === 1 ? '' : 's'}
            {!isOpen && fields.length > 0 && ` · ${fields.map(f => f.name).join(', ')}`}
          </span>
        </button>
        <span className="adm-state" style={{ '--state-c': fields.length ? 'var(--ok)' : 'var(--faint)' } as CSSProperties}>
          {fields.length ? 'Activa' : 'Sin canchas'}
        </span>
        {branch.maps_url && (
          <a className="ve-map fs-underline" href={branch.maps_url} target="_blank" rel="noreferrer">Mapa</a>
        )}
        <RowMenu
          label={`Opciones de ${branch.name}`}
          items={[
            { label: 'Editar sede', onSelect: () => onEdit(branch) },
            { label: 'Eliminar sede', danger: true, onSelect: () => onDelete(branch) }
          ]}
        />
      </div>

      <div id={panelId} className="ve-panel" inert={!isOpen}>
        <div className="ve-panel-inner">
          <div className="ve-fields">
            {fields.map((field, i) => (
              <div key={field.id} className="ve-pitch" style={{ '--i': i } as CSSProperties}>
                <button type="button" className="ve-pitch-main" onClick={() => onEditField(field)} aria-label={`Editar ${field.name}`}>
                  <span>{field.name}</span>
                </button>
                <button type="button" className="ve-pitch-del" onClick={() => onDeleteField(field)} aria-label={`Eliminar ${field.name}`}>×</button>
              </div>
            ))}
            <button type="button" className="ve-pitch-add" onClick={() => onAddField(branch)}>+ Cancha</button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default BranchManagerCard
