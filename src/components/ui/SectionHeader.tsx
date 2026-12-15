import type { ReactNode } from "react"
import "./ui.css"

type SectionHeaderProps = {
  title: ReactNode
  /** Texto pequeño en mayúsculas arriba del título. */
  eyebrow?: ReactNode
  /** Enlace o botón a la derecha ("Ver todo", "Capturar"). */
  action?: ReactNode
  /** Nivel del encabezado (default h2). */
  as?: "h2" | "h3"
  /** Sin la regla negra de arriba. */
  plain?: boolean
  id?: string
  className?: string
}

/** Encabezado de sección editorial: regla superior + título + acción. */
export function SectionHeader({ title, eyebrow, action, as: Tag = "h2", plain, id, className = "" }: SectionHeaderProps) {
  return (
    <div className={`fs-section-head ${plain ? "fs-section-head--plain" : ""} ${className}`.trim()}>
      <div>
        {eyebrow && <span className="fs-eyebrow">{eyebrow}</span>}
        <Tag id={id}>{title}</Tag>
      </div>
      {action && <div className="fs-section-head-action">{action}</div>}
    </div>
  )
}
