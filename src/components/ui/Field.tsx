import { useId } from "react"
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react"
import "./ui.css"

type Base = {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  className?: string
}

type InputField = Base & { as?: "input" } & InputHTMLAttributes<HTMLInputElement>
type TextareaField = Base & { as: "textarea" } & TextareaHTMLAttributes<HTMLTextAreaElement>
type SelectField = Base & { as: "select"; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>

export type FieldProps = InputField | TextareaField | SelectField

/**
 * Etiqueta + control + ayuda/error, ya conectados para lectores de pantalla.
 *
 *   <Field label="Fecha" type="date" value={...} onChange={...} />
 *   <Field as="textarea" label="Crónica" rows={4} />
 *   <Field as="select" label="Sede"><option>…</option></Field>
 */
export function Field(props: FieldProps) {
  const { label, hint, error, className = "", as = "input", ...rest } = props as Base & { as?: string; id?: string; [k: string]: unknown }
  const autoId = useId()
  const id = (rest.id as string) || autoId
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined
  const common = { id, className: "fs-input", "aria-describedby": describedBy, "aria-invalid": error ? true : undefined }

  let control: ReactNode
  if (as === "textarea") control = <textarea {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...common} />
  else if (as === "select") control = <select {...(rest as SelectHTMLAttributes<HTMLSelectElement>)} {...common} />
  else control = <input {...(rest as InputHTMLAttributes<HTMLInputElement>)} {...common} />

  return (
    <div className={`fs-field ${error ? "fs-field--invalid" : ""} ${className}`.trim()}>
      <label htmlFor={id} className="fs-field-label">{label}</label>
      {control}
      {hint && !error && <span id={hintId} className="fs-field-hint">{hint}</span>}
      {error && <span id={errId} className="fs-field-error" role="alert">{error}</span>}
    </div>
  )
}
