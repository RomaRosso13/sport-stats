import type { ButtonHTMLAttributes, ReactNode } from "react"
import "./ui.css"

type PillProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & {
  /** Encendida / apagada (se expone como aria-pressed). */
  active?: boolean
  /** Número opcional junto al texto, p. ej. cuántos equipos hay. */
  count?: number
  children: ReactNode
}

/** Filtro tipo píldora (categorías, Ligas/Torneos, etc.). */
export function Pill({ active = false, count, className = "", children, type = "button", ...rest }: PillProps) {
  return (
    <button type={type} className={`fs-pill ${className}`.trim()} aria-pressed={active} {...rest}>
      {children}
      {count !== undefined && <span className="fs-pill-count">{count}</span>}
    </button>
  )
}

type PillGroupProps<T extends string> = {
  options: readonly T[] | { value: T; label: ReactNode; count?: number }[]
  value: NoInfer<T>
  onChange: (value: NoInfer<T>) => void
  label: string
  className?: string
}

/** Fila de píldoras donde solo una está activa. */
export function PillGroup<T extends string>({ options, value, onChange, label, className = "" }: PillGroupProps<T>) {
  const items = options.map(o => (typeof o === "string" ? { value: o as T, label: o as ReactNode, count: undefined } : o))
  return (
    <div role="group" aria-label={label} className={className} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {items.map(o => (
        <Pill key={o.value} active={o.value === value} count={o.count} onClick={() => onChange(o.value)}>
          {o.label}
        </Pill>
      ))}
    </div>
  )
}
