import { useId } from "react"
import type { CSSProperties, ReactNode } from "react"
import { Link } from "react-router-dom"
import TeamLogo from "../common/TeamLogo"
import { getContrastText, isValidHex } from "../../utils/colorMath"
import "./TeamStripe.css"

/**
 * Rediseño 2027 · "Franjas de color" (reemplaza TeamCard).
 * Cada equipo es una franja de su color con el nombre gigante. Al tocarla se
 * abre y muestra los datos que mandes en `stats` y un enlace al perfil.
 *
 *   <TeamStripeList>
 *     {teams.map((t, i) => (
 *       <TeamStripe key={t.id} team={t} index={i} tag="VARONIL · 1º · 7–1"
 *         open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)}
 *         stats={[{ label: "Récord", value: "7–1" }]} to={`/${slug}/equipos/${t.id}`} />
 *     ))}
 *   </TeamStripeList>
 */

type Team = { id: string | number; name: string; logo_url?: string | null; primary_color?: string | null }

type TeamStripeProps = {
  team: Team
  /** Texto pequeño a la derecha: categoría, posición, récord. */
  tag?: ReactNode
  open?: boolean
  onToggle?: () => void
  /** Números grandes que aparecen al abrir. */
  stats?: { label: ReactNode; value: ReactNode }[]
  /** Contenido extra al abrir (p. ej. últimos 5 resultados, coach). */
  children?: ReactNode
  /** Enlace "Ver equipo". */
  to?: string
  linkLabel?: string
  index?: number
  className?: string
}

const FALLBACK = "#0E0E10"

export function TeamStripe({ team, tag, open = false, onToggle, stats = [], children, to, linkLabel = "Ver equipo", index = 0, className = "" }: TeamStripeProps) {
  const panelId = useId()
  const bg = isValidHex(team.primary_color ?? undefined) ? (team.primary_color as string) : FALLBACK
  const fg = getContrastText(bg)
  const style = { "--stripe-bg": bg, "--stripe-fg": fg, "--i": index } as CSSProperties
  const expandable = Boolean(onToggle)

  const head = (
    <>
      <span className="fs-stripe-name">{team.name}</span>
      <span className="fs-stripe-side">
        {tag && <span className="fs-stripe-tag">{tag}</span>}
        <TeamLogo logoUrl={team.logo_url} name={team.name} alt="" className="fs-stripe-logo" />
        {expandable && (
          <svg className="fs-stripe-chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}
      </span>
    </>
  )

  return (
    <div className={`fs-stripe fs-rise ${open ? "is-open" : ""} ${className}`.trim()} style={style}>
      {expandable ? (
        <button type="button" className="fs-stripe-head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          {head}
        </button>
      ) : to ? (
        <Link to={to} className="fs-stripe-head">{head}</Link>
      ) : (
        <div className="fs-stripe-head">{head}</div>
      )}

      {expandable && (
        <div id={panelId} className="fs-stripe-panel" role="region" aria-label={team.name} inert={!open}>
          <div className="fs-stripe-panel-inner">
            <div className="fs-stripe-det">
              {stats.map((s, i) => (
                <div key={i} className="fs-stripe-stat">
                  <span className="fs-stripe-v">{s.value}</span>
                  <span className="fs-stripe-l">{s.label}</span>
                </div>
              ))}
              {to && (
                <Link to={to} className="fs-stripe-link">
                  {linkLabel}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </Link>
              )}
            </div>
            {children && <div className="fs-stripe-extra">{children}</div>}
          </div>
        </div>
      )}
    </div>
  )
}

export function TeamStripeList({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`fs-stripes ${className}`.trim()}>{children}</div>
}

export default TeamStripe
