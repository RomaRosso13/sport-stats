import type { ReactNode } from 'react'
import { useOptionalSeason } from '../../context/SeasonContext'
import { seasonMeta } from '../../utils/seasonNav'

// Rediseño 2027 · Encabezado de las pantallas de admin (maquetas
// "Rediseño 2027 · completo"): eyebrow pequeño, título gigante con
// entrada en máscara y las acciones de la página a la derecha.
type AdminPageHeaderProps = {
  title: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  /** Contenido debajo del título (p. ej. el párrafo de ayuda). */
  children?: ReactNode
  /** Muestra en qué temporada se trabaja. false en pantallas que no dependen de la temporada. */
  showSeason?: boolean
}

function AdminPageHeader({ title, eyebrow, actions, children, showSeason = true }: AdminPageHeaderProps) {
  const ctx = useOptionalSeason()
  const season = showSeason ? ctx?.season : null
  const past = season ? !seasonMeta(season, ctx?.seasons || []).isLatest : false

  return (
    <header className="adm-head">
      <div className="adm-head-row">
        <div className="adm-head-text">
          {(eyebrow || season) && (
            <span className="adm-head-eyebrow">
              {season && (
                <span className={`adm-season-chip${past ? ' is-past' : ''}`} title="Temporada en la que estás trabajando">
                  <i aria-hidden="true" />{season.name}{past ? ' · anterior' : ''}
                </span>
              )}
              {eyebrow && <span className="fs-eyebrow">{eyebrow}</span>}
            </span>
          )}
          <h1 className="adm-title"><span className="adm-title-mask"><span>{title}</span></span></h1>
        </div>
        {actions && <div className="adm-head-actions">{actions}</div>}
      </div>
      {children}
    </header>
  )
}

export default AdminPageHeader
