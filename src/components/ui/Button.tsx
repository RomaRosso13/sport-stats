import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react"
import { Link } from "react-router-dom"
import "./ui.css"

type Variant = "solid" | "accent" | "ghost" | "light" | "danger"
type Size = "sm" | "md" | "lg"

type CommonProps = {
  variant?: Variant
  size?: Size
  /** Ícono antes del texto. */
  icon?: ReactNode
  /** Flecha al final que se desliza en hover. */
  arrow?: boolean
  block?: boolean
  /** Botón cuadrado solo con ícono: requiere aria-label. */
  iconOnly?: boolean
  className?: string
  children?: ReactNode
}

type AsButton = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { to?: undefined; href?: undefined }
type AsRouterLink = CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { to: string; href?: undefined }
type AsAnchor = CommonProps & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; to?: undefined }

export type ButtonProps = AsButton | AsRouterLink | AsAnchor

const Arrow = () => (
  <svg className="fs-btn-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)

/**
 * Botón del rediseño. Se vuelve <Link> si recibe `to`, <a> si recibe `href`
 * y <button type="button"> en cualquier otro caso.
 */
export function Button(props: ButtonProps) {
  const { variant = "solid", size = "md", icon, arrow, block, iconOnly, className = "", children, ...rest } = props

  const cls = [
    "fs-btn",
    variant !== "solid" && `fs-btn--${variant}`,
    size !== "md" && `fs-btn--${size}`,
    block && "fs-btn--block",
    iconOnly && "fs-btn--icon",
    className,
  ].filter(Boolean).join(" ")

  const content = (
    <>
      {icon}
      {children}
      {arrow && <Arrow />}
    </>
  )

  if ("to" in rest && rest.to !== undefined) {
    const { to, ...linkRest } = rest as AsRouterLink
    return <Link to={to} className={cls} {...linkRest}>{content}</Link>
  }
  if ("href" in rest && rest.href !== undefined) {
    return <a className={cls} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>{content}</a>
  }
  const { type = "button", ...btnRest } = rest as ButtonHTMLAttributes<HTMLButtonElement>
  return <button type={type} className={cls} {...btnRest}>{content}</button>
}
