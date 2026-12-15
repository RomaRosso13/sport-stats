import { useReplayAnimation } from "../../hooks/useReplayAnimation"
import "./ui.css"

type StepperProps = {
  value: number
  onChange: (value: number) => void
  /** Qué se está contando, para las etiquetas de accesibilidad ("puntos de Jaguares"). */
  label: string
  min?: number
  max?: number
  step?: number
  size?: "sm" | "md" | "lg"
  /** Bloquea ambos botones (p. ej. partido ya terminado). */
  disabled?: boolean
  className?: string
}

/** Contador con − y +. El número rebota al cambiar. */
export function Stepper({ value, onChange, label, min = 0, max = Infinity, step = 1, size = "md", disabled = false, className = "" }: StepperProps) {
  const bump = useReplayAnimation(value, "fs-bump", { initial: false })
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)))
  return (
    <div className={`fs-stepper ${size !== "md" ? `fs-stepper--${size}` : ""} ${className}`.trim()} role="group" aria-label={label}>
      <button type="button" onClick={() => set(value - step)} disabled={disabled || value <= min} aria-label={`Restar ${label}`}>−</button>
      <output aria-live="polite" className={bump}>{value}</output>
      <button type="button" onClick={() => set(value + step)} disabled={disabled || value >= max} aria-label={`Sumar ${label}`}>+</button>
    </div>
  )
}
