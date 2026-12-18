import { useEffect, useRef, useState } from "react"
import { usePrefersReducedMotion } from "./usePrefersReducedMotion"

type Options = {
  /** Duración en ms (default 900). */
  duration?: number
  /** No empieza a contar hasta que sea true (p. ej. el inView de useInView). */
  enabled?: boolean
  /** Decimales a mostrar (default 0). */
  decimals?: number
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t))

/**
 * Cuenta de forma animada hasta `target`. Si el target cambia, anima desde
 * el valor actual al nuevo (útil para marcadores en vivo).
 *
 *   const pts = useCountUp(212, { enabled: inView })
 */
export function useCountUp(target: number, { duration = 900, enabled = true, decimals = 0 }: Options = {}) {
  const reduced = usePrefersReducedMotion()
  const [value, setValue] = useState(reduced ? target : 0)
  const fromRef = useRef(value)

  useEffect(() => {
    if (!enabled) return
    // Sin animación: se muestra el target directo (ver `shown` abajo).
    if (reduced || !Number.isFinite(target)) {
      fromRef.current = target
      return
    }

    const from = fromRef.current
    const start = performance.now()
    let frame = 0

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const next = from + (target - from) * easeOutExpo(t)
      fromRef.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration, enabled, reduced])

  const shown = reduced || !Number.isFinite(target) ? target : value
  const factor = Math.pow(10, decimals)
  return Math.round(shown * factor) / factor
}
