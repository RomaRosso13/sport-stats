import type { ReactNode } from 'react'

// Rediseño 2027 · Encabezado de las pantallas de admin (maquetas
// "Rediseño 2027 · completo"): eyebrow pequeño, título gigante con
// entrada en máscara y las acciones de la página a la derecha.
type AdminPageHeaderProps = {
  title: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  /** Contenido debajo del título (p. ej. el párrafo de ayuda). */
  children?: ReactNode
}

function AdminPageHeader({ title, eyebrow, actions, children }: AdminPageHeaderProps) {
  return (
    <header className="adm-head">
      <div className="adm-head-row">
        <div className="adm-head-text">
          {eyebrow && <span className="fs-eyebrow">{eyebrow}</span>}
          <h1 className="adm-title"><span className="adm-title-mask"><span>{title}</span></span></h1>
        </div>
        {actions && <div className="adm-head-actions">{actions}</div>}
      </div>
      {children}
    </header>
  )
}

export default AdminPageHeader
