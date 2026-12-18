import type { ReactNode } from 'react'
import '../ui/ui.css'
import './CategorySwitcher.css'

const CATEGORY_LABELS = {
  Mixto: 'Mixto',
  Femenil: 'Femenil',
  Varonil: 'Varonil'
}

// Rediseño 2027 · Encabezado de página editorial + píldoras de categoría.
// Sin `title` se comporta como antes (el nombre de la categoría es el
// protagonista). Con `title`, el título de la página va gigante y la
// categoría pasa al texto chico de arriba.
type Category = { id: string | number; type?: string | null; name?: string | null }

type Props = {
  categories: Category[]
  active: Category | null | undefined
  onChange: (cat: Category) => void
  label?: string
  /** Título de la página ("Calendario", "Resultados"…). */
  title?: ReactNode
  /** Texto extra a la derecha del eyebrow ("Temporada 2027"). */
  eyebrow?: ReactNode
}

function CategorySwitcher({ categories, active, onChange, label = 'Categoría', title, eyebrow }: Props) {
  if (!categories || categories.length === 0) {
    if (!title) return null
    return (
      <header className="category-switcher">
        <div className="category-switcher-current">
          {eyebrow && <span className="category-switcher-eyebrow">{eyebrow}</span>}
          <h1 className="category-switcher-title"><span className="fs-mask"><span>{title}</span></span></h1>
        </div>
      </header>
    )
  }

  const activeLabel = CATEGORY_LABELS[active?.type] || active?.type || 'Selecciona una categoría'

  return (
    <header className="category-switcher">
      <div className="category-switcher-current">
        <span className="category-switcher-eyebrow">
          {eyebrow ? <>{eyebrow} · </> : null}{title ? activeLabel : label}
        </span>
        {title ? (
          <h1 className="category-switcher-title"><span className="fs-mask"><span>{title}</span></span></h1>
        ) : (
          <span className="category-switcher-name" key={active?.id}>{activeLabel}</span>
        )}
      </div>

      {categories.length > 1 && (
        <div className="category-switcher-tabs" role="group" aria-label={label}>
          {categories.map(cat => {
            const isActive = String(cat.id) === String(active?.id)
            return (
              <button
                key={cat.id}
                type="button"
                className={`fs-pill category-switcher-tab ${isActive ? 'active' : ''}`}
                aria-pressed={isActive}
                onClick={() => onChange(cat)}
              >
                {CATEGORY_LABELS[cat.type] || cat.type}
              </button>
            )
          })}
        </div>
      )}
    </header>
  )
}

export default CategorySwitcher
