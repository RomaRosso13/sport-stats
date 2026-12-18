import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react"
import { createPortal } from "react-dom"
import { useConfirm } from "../../context/ConfirmContext"
import "./Modal.css"

// Rediseño de modales (maqueta "Rediseño de modales"): un solo modal para
// toda la app. Entra con un pequeño rebote, sale con animación (también
// cuando el padre lo desmonta), cabecera con contexto + título + ✕, pie fijo,
// error junto al formulario con una sacudida, pasos con barra de avance,
// estado de "listo" y, en celular, hoja desde abajo que se cierra al
// deslizarla. Esc cierra solo el de hasta arriba; el foco no sale del modal
// y regresa al botón que lo abrió.

export type ModalSuccess = { title: ReactNode; text?: ReactNode; actions?: ReactNode; color?: string }

type ModalProps = {
  onClose: () => void
  title: ReactNode
  /** Texto chico arriba del título ("Equipos · Primavera 2027"). */
  eyebrow?: ReactNode
  /** Escudo o ícono a la izquierda del título. */
  icon?: ReactNode
  /** Color de la franja superior. */
  accent?: string
  tone?: "default" | "danger"
  size?: "sm" | "md" | "lg" | "xl"
  /** Clase extra del panel (estilos propios de cada modal). */
  className?: string
  /** Si se pasa, cuerpo + pie son un <form> (Enter guarda). */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void
  footer?: ReactNode
  /** Texto a la izquierda del pie. */
  hint?: ReactNode
  error?: ReactNode
  /** Mientras guarda no se puede cerrar. */
  busy?: boolean
  /** Hay cambios sin guardar: pregunta antes de cerrar. */
  dirty?: boolean
  steps?: { current: number; total: number; label?: ReactNode }
  success?: ModalSuccess | null
  /** Para confirmaciones: role="alertdialog". */
  alert?: boolean
  children?: ReactNode
}

const stack: string[] = []
let openCount = 0

export function Modal({
  onClose, title, eyebrow, icon, accent, tone = "default", size = "md", className = "", onSubmit, footer, hint,
  error, busy, dirty, steps, success, alert, children
}: ModalProps) {
  const id = useId()
  const titleId = `${id}-title`
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const mountedAt = useRef(0)
  const confirm = useConfirm()
  const [drag, setDrag] = useState(0)
  const dragStart = useRef<number | null>(null)

  const busyRef = useRef(busy)
  const dirtyRef = useRef(dirty)
  const closeRef = useRef(onClose)
  useEffect(() => { busyRef.current = busy; dirtyRef.current = dirty; closeRef.current = onClose })

  const requestClose = useCallback(async () => {
    if (busyRef.current) return
    if (dirtyRef.current) {
      const ok = await confirm({ title: "¿Cerrar sin guardar?", message: "Perderás lo que escribiste.", confirmLabel: "Cerrar", cancelLabel: "Seguir editando", danger: true })
      if (!ok) return
    }
    closeRef.current()
  }, [confirm])

  // Montaje: pila de modales, bloqueo del scroll, foco y Esc.
  useEffect(() => {
    mountedAt.current = Date.now()
    const previous = document.activeElement as HTMLElement | null
    stack.push(id)
    openCount++
    document.body.classList.add("fs-modal-open")

    const panel = panelRef.current
    const first = panel?.querySelector<HTMLElement>("[autofocus], .fs-modal-body input:not([type=hidden]):not([disabled]), .fs-modal-body select, .fs-modal-body textarea, [data-autofocus]")
    ;(first || panel)?.focus({ preventScroll: true })

    function onKey(e: KeyboardEvent) {
      if (stack[stack.length - 1] !== id) return
      if (e.key === "Escape") { e.stopPropagation(); requestClose() }
      if (e.key === "Tab" && panelRef.current) {
        const items = [...panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter(el => el.offsetParent !== null)
        if (!items.length) return
        const firstEl = items[0]
        const lastEl = items[items.length - 1]
        if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus() }
        else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus() }
      }
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      const i = stack.lastIndexOf(id)
      if (i >= 0) stack.splice(i, 1)
      openCount = Math.max(0, openCount - 1)
      if (!openCount) document.body.classList.remove("fs-modal-open")
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [id, requestClose])

  // Salida animada: al desmontarse se deja una copia que se desvanece.
  useLayoutEffect(() => {
    const node = backdropRef.current
    return () => {
      if (!node || Date.now() - mountedAt.current < 150) return
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
      const ghost = node.cloneNode(true) as HTMLElement
      ghost.classList.add("is-leaving")
      ghost.setAttribute("aria-hidden", "true")
      ghost.removeAttribute("id")
      document.body.appendChild(ghost)
      window.setTimeout(() => ghost.remove(), 260)
    }
  }, [])

  // Error nuevo: sacudida.
  useEffect(() => {
    const panel = panelRef.current
    if (!error || !panel) return
    panel.classList.remove("is-shaking")
    void panel.offsetWidth
    panel.classList.add("is-shaking")
  }, [error])

  // Celular: deslizar la rayita hacia abajo cierra.
  function onDragStart(e: ReactPointerEvent<HTMLDivElement>) {
    dragStart.current = e.clientY
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onDragMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragStart.current == null) return
    setDrag(Math.max(0, e.clientY - dragStart.current))
  }
  function onDragEnd() {
    if (dragStart.current == null) return
    dragStart.current = null
    if (drag > 110) requestClose()
    setDrag(0)
  }

  const Panel = onSubmit ? "form" : "div"
  const panelStyle = {
    ...(accent ? { "--modal-accent": accent } : {}),
    ...(drag ? { transform: `translateY(${drag}px)`, transition: "none" } : {})
  } as CSSProperties

  const content = (
    <div
      ref={backdropRef}
      className="fs-modal-backdrop"
      onMouseDown={e => { if (e.target === e.currentTarget) requestClose() }}
    >
      <Panel
        ref={panelRef as never}
        className={`fs-modal fs-modal--${size} fs-modal--${tone} ${accent ? "has-accent" : ""} ${success ? "is-success" : ""} ${className}`.trim()}
        role={alert ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={panelStyle}
        onSubmit={onSubmit as never}
        noValidate={onSubmit ? true : undefined}
      >
        <div className="fs-modal-grip" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd} aria-hidden="true"><span /></div>

        {success ? (
          <div className="fs-modal-success" style={success.color ? ({ "--modal-accent": success.color } as CSSProperties) : undefined}>
            <span className="fs-modal-check" aria-hidden="true">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
            </span>
            <h2 id={titleId} className="fs-modal-success-title" role="status">{success.title}</h2>
            {success.text && <p className="fs-modal-success-text">{success.text}</p>}
            <div className="fs-modal-success-actions">
              {success.actions ?? <button type="button" className="fs-btn" onClick={() => closeRef.current()} autoFocus>Listo</button>}
            </div>
          </div>
        ) : (
          <>
            <header className="fs-modal-head">
              {icon && <span className="fs-modal-icon">{icon}</span>}
              <div className="fs-modal-titles">
                {(eyebrow || steps) && (
                  <span className="fs-modal-eyebrow">
                    {steps ? `Paso ${steps.current} de ${steps.total}${steps.label ? ' · ' : ''}` : ''}{steps?.label}
                    {steps && eyebrow ? ' · ' : ''}{eyebrow}
                  </span>
                )}
                <h2 id={titleId} className="fs-modal-title">{title}</h2>
              </div>
              <button type="button" className="fs-modal-x" onClick={requestClose} disabled={busy} aria-label="Cerrar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
              {steps && (
                <div className="fs-modal-steps" aria-hidden="true">
                  {Array.from({ length: steps.total }, (_, i) => <span key={i} className={i < steps.current ? "is-done" : ""} />)}
                </div>
              )}
            </header>

            <div className="fs-modal-body">
              {children}
              {error && (
                <div className="fs-modal-error" role="alert">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" /></svg>
                  <span>{error}</span>
                </div>
              )}
            </div>

            {(footer || hint) && (
              <footer className="fs-modal-foot">
                {hint && <span className="fs-modal-hint">{hint}</span>}
                <div className="fs-modal-actions">{footer}</div>
              </footer>
            )}
          </>
        )}
      </Panel>
    </div>
  )

  return createPortal(content, document.body)
}

/** Botón que hay que mantener presionado para confirmar (borrar cosas importantes). */
export function HoldButton({ onConfirm, children, duration = 1000, disabled, className = "" }: { onConfirm: () => void; children: ReactNode; duration?: number; disabled?: boolean; className?: string }) {
  const [progress, setProgress] = useState(0)
  const raf = useRef<number | null>(null)
  const start = useRef(0)
  const done = useRef(false)

  const stop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current)
    raf.current = null
    if (!done.current) setProgress(0)
  }, [])
  useEffect(() => stop, [stop])

  function begin() {
    if (disabled || done.current) return
    start.current = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - start.current) / duration)
      setProgress(p)
      if (p >= 1) { done.current = true; raf.current = null; onConfirm(); return }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }

  return (
    <button
      type="button"
      className={`fs-hold ${className}`.trim()}
      disabled={disabled}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // Teclado: Enter/Espacio confirma directo (no se puede "mantener").
      onKeyDown={e => { if ((e.key === "Enter" || e.key === " ") && !done.current) { e.preventDefault(); done.current = true; onConfirm() } }}
      style={{ "--hold": progress } as CSSProperties}
    >
      <span className="fs-hold-fill" aria-hidden="true" />
      <span className="fs-hold-label">{children}</span>
    </button>
  )
}
