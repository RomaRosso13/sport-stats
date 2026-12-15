import { useEffect, useRef, useState } from "react"

type Options = {
  /** Deja de observar después de la primera vez (default: true). */
  once?: boolean
  rootMargin?: string
  threshold?: number
}

/**
 * Avisa cuando un elemento entra en pantalla. Se usa con la clase
 * `fs-reveal` de motion.css:
 *
 *   const [ref, inView] = useInView<HTMLElement>()
 *   <section ref={ref} className={`fs-reveal ${inView ? "is-in" : ""}`}>
 *
 * Sin IntersectionObserver (navegadores viejos) devuelve true de inmediato
 * para que el contenido nunca quede oculto.
 */
export function useInView<T extends Element = HTMLDivElement>({
  once = true,
  rootMargin = "0px 0px -10% 0px",
  threshold = 0.15,
}: Options = {}) {
  const ref = useRef<T | null>(null)
  const [inView, setInView] = useState(
    () => typeof window === "undefined" || !("IntersectionObserver" in window)
  )

  useEffect(() => {
    const el = ref.current
    if (!el || !("IntersectionObserver" in window)) return

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          if (once) io.disconnect()
        } else if (!once) {
          setInView(false)
        }
      },
      { rootMargin, threshold }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [once, rootMargin, threshold])

  return [ref, inView] as const
}
