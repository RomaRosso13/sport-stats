import { useState } from "react"

/**
 * Devuelve una clase que alterna entre dos animaciones idénticas cada vez
 * que `key` cambia. El navegador solo reinicia una animación si cambia su
 * nombre, así que alternar -a / -b la vuelve a reproducir sin desmontar nada.
 *
 *   const replay = useReplayAnimation(categoria)          // "fs-replay-a" | "fs-replay-b"
 *   const bump = useReplayAnimation(score, "fs-bump")     // "fs-bump-a" | "fs-bump-b"
 *
 * En el primer render devuelve la variante -a (anima la entrada normal).
 * Con { initial: false } no anima al montar, solo en los cambios
 * (útil para el rebote de un marcador).
 */
export function useReplayAnimation(key: unknown, base = "fs-replay", { initial = true }: { initial?: boolean } = {}) {
  const [prevKey, setPrevKey] = useState(key)
  const [changes, setChanges] = useState(0)

  // Patrón de React para "guardar el valor del render anterior":
  // actualizar estado durante el render cuando cambia una prop.
  if (!Object.is(prevKey, key)) {
    setPrevKey(key)
    setChanges(n => n + 1)
  }

  if (changes === 0 && !initial) return ""
  return `${base}-${changes % 2 ? "b" : "a"}`
}
