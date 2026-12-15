import { useEffect, useId, useRef, useState } from 'react'
import './RowMenu.css'

// Rediseño 2027 · Botón "⋯" de un renglón con sus acciones en un menú
// pequeño (maquetas de Equipos y Usuarios). Se cierra con Escape, al
// elegir una opción o al hacer clic fuera.

export type RowMenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }

type RowMenuProps = { label: string; items: RowMenuItem[] }

function RowMenu({ label, items }: RowMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus() }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    // Enfoca la primera opción al abrir.
    wrapRef.current?.querySelector<HTMLButtonElement>('.row-menu-list button:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="row-menu" ref={wrapRef} onClick={e => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        className="adm-more"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(o => !o)}
      >
        ⋯
      </button>
      {open && (
        <div id={menuId} className="row-menu-list" role="group" aria-label={label}>
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              className={item.danger ? 'is-danger' : ''}
              disabled={item.disabled}
              onClick={() => { setOpen(false); item.onSelect() }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default RowMenu
