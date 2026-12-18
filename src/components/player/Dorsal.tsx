import type { CSSProperties, ReactNode } from "react"
import { Link } from "react-router-dom"
import { isTooLightForPaper, isValidHex } from "../../utils/colorMath"
import "./Dorsal.css"

/**
 * Rediseño 2027 · "Dorsal" (reemplaza PlayerRow, tarjetas de líderes y
 * CompletePlayersCard). El número de la playera es el protagonista: va hueco
 * con el contorno del color del equipo y se rellena al pasar el cursor o
 * cuando el jugador es líder (`lead`).
 *
 *   <DorsalGrid>
 *     {players.map((p, i) => <Dorsal key={p.id} number={p.number} name={p.name}
 *        detail={p.position} color={team.primary_color} to={`/${slug}/jugadores/${p.id}`} index={i} />)}
 *   </DorsalGrid>
 *
 *   // Líder de una estadística
 *   <Dorsal lead number={7} name="L. Ortega" detail="Águilas" color="#A16207"
 *     stat={{ value: 14, label: "Touchdowns" }} />
 */

type DorsalProps = {
  number?: number | string | null
  name: string
  /** Segunda línea: posición, equipo, etc. */
  detail?: ReactNode
  /** Color del equipo (hex). Sin color válido usa tinta. */
  color?: string | null
  /** Relleno permanente (líder, capitán, seleccionado). */
  lead?: boolean
  /** Estadística grande a la derecha del número. */
  stat?: { value: ReactNode; label: ReactNode }
  /** Etiqueta chica arriba ("Líder en TD", "#1", "Capitán"). */
  badge?: ReactNode
  size?: "md" | "lg"
  to?: string
  onClick?: () => void
  /** Extra debajo del nombre (p. ej. ranking por estadística). */
  children?: ReactNode
  index?: number
  className?: string
}

export function Dorsal({ number, name, detail, color, lead, stat, badge, size = "md", to, onClick, children, index = 0, className = "" }: DorsalProps) {
  const hasNumber = number !== null && number !== undefined && String(number).trim() !== ""
  const valid = isValidHex(color ?? undefined)
  const c = valid ? (color as string) : "var(--ink)"
  // Colores muy claros (amarillo pálido, blanco) no se ven como contorno sobre papel.
  const stroke = valid && isTooLightForPaper(color) ? "var(--ink)" : c
  const style = { "--c": c, "--c-stroke": stroke, "--i": index } as CSSProperties

  const cls = [
    "fs-ds",
    "fs-rise",
    lead && "is-lead",
    !hasNumber && "is-empty",
    size === "lg" && "fs-ds--lg",
    (to || onClick) && "is-interactive",
    className,
  ].filter(Boolean).join(" ")

  const content = (
    <>
      {badge && <span className="fs-ds-badge">{badge}</span>}
      <span className="fs-ds-top">
        <span className="fs-ds-n" aria-hidden="true">{hasNumber ? number : "00"}</span>
        {stat && (
          <span className="fs-ds-stat">
            <span className="fs-ds-sv">{stat.value}</span>
            <span className="fs-ds-sl">{stat.label}</span>
          </span>
        )}
      </span>
      <span className="fs-ds-name">
        <span className="fs-sr-only">{hasNumber ? `Número ${number}, ` : "Sin número, "}</span>
        {name}
      </span>
      {detail && <span className="fs-ds-detail">{detail}</span>}
      {children && <span className="fs-ds-extra">{children}</span>}
      <span className="fs-ds-line" aria-hidden="true" />
    </>
  )

  if (to) return <Link to={to} className={cls} style={style}>{content}</Link>
  if (onClick) return <button type="button" className={cls} style={style} onClick={onClick} aria-pressed={lead}>{content}</button>
  return <div className={cls} style={style}>{content}</div>
}

export function DorsalGrid({ children, min = 180, className = "" }: { children: ReactNode; min?: number; className?: string }) {
  return (
    <div className={`fs-dorsals ${className}`.trim()} style={{ "--ds-min": `${min}px` } as CSSProperties}>
      {children}
    </div>
  )
}

export default Dorsal
