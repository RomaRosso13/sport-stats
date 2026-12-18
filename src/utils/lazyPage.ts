import { lazy } from 'react'
import type { ComponentType } from 'react'

// Mejoras · E4 — Pantallas que se descargan solo cuando alguien entra.
// Si se publicó una versión nueva mientras la página estaba abierta, el
// archivo viejo ya no existe: se recarga una vez para traer la versión
// nueva (y no se queda en blanco).
const KEY = 'fs-chunk-reload'

export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() =>
    load()
      .then(mod => {
        try { sessionStorage.removeItem(KEY) } catch { /* modo privado */ }
        return mod
      })
      .catch(err => {
        let retried = false
        try { retried = sessionStorage.getItem(KEY) === '1' } catch { /* modo privado */ }
        if (!retried) {
          try { sessionStorage.setItem(KEY, '1') } catch { /* modo privado */ }
          window.location.reload()
          return new Promise<never>(() => {})
        }
        throw err
      })
  )
}
