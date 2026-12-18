import { useId } from "react"
import type { CSSProperties, ReactNode } from "react"
import "./ui.css"

type ToggleProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Texto visible a la izquierda. Si no hay, pasa ariaLabel. */
  label?: ReactNode
  ariaLabel?: string
  disabled?: boolean
  /** Color cuando está encendido (p. ej. el color del equipo). Default: tinta. */
  color?: string
  className?: string
}

/** Interruptor encendido/apagado (role="switch"). */
export function Toggle({ checked, onChange, label, ariaLabel, disabled, color, className = "" }: ToggleProps) {
  const id = useId()
  const sw = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ? undefined : ariaLabel}
      disabled={disabled}
      className="fs-toggle"
      style={color ? ({ "--toggle-on": color } as CSSProperties) : undefined}
      onClick={() => onChange(!checked)}
    />
  )
  if (!label) return <span className={className}>{sw}</span>
  return (
    <label htmlFor={id} className={`fs-toggle-row ${className}`.trim()}>
      <span>{label}</span>
      {sw}
    </label>
  )
}
