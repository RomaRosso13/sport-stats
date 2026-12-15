import { useLayoutEffect, useRef, useState } from "react"
import type { KeyboardEvent, ReactNode } from "react"
import "./ui.css"

type Option<T extends string> = { value: T; label: ReactNode }

type SegmentedProps<T extends string> = {
  options: readonly T[] | Option<T>[]
  value: NoInfer<T>
  onChange: (value: NoInfer<T>) => void
  /** Texto para lectores de pantalla (p. ej. "Estado del partido"). */
  label: string
  /** Ocupa todo el ancho y reparte los botones. */
  block?: boolean
  className?: string
}

/**
 * Control segmentado con una "pastilla" que se desliza a la opción activa.
 * Se comporta como un radiogroup: flechas izquierda/derecha cambian opción.
 */
export function Segmented<T extends string>({ options, value, onChange, label, block, className = "" }: SegmentedProps<T>) {
  const items: Option<T>[] = options.map(o => (typeof o === "string" ? { value: o as T, label: o } : o))
  const wrapRef = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null)

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const measure = () => {
      const active = wrap.querySelector<HTMLButtonElement>('button[aria-checked="true"]')
      if (active) setThumb({ x: active.offsetLeft, w: active.offsetWidth })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [value, items.length])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
    e.preventDefault()
    const i = items.findIndex(o => o.value === value)
    const next = items[(i + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length]
    onChange(next.value)
    requestAnimationFrame(() => wrapRef.current?.querySelector<HTMLButtonElement>('button[aria-checked="true"]')?.focus())
  }

  return (
    <div
      ref={wrapRef}
      role="radiogroup"
      aria-label={label}
      className={`fs-seg ${block ? "fs-seg--block" : ""} ${className}`.trim()}
      onKeyDown={onKeyDown}
    >
      {thumb && <span className="fs-seg-thumb" aria-hidden="true" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} />}
      {items.map(o => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
