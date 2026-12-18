import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import UndoToast from '../components/common/UndoToast'
import { UndoQueue } from '../utils/undoQueue'
import { useToast } from './ToastContext'

// Mejoras · B11 — Deshacer. Uso:
//   const undo = useUndo()
//   // Borrado: se oculta ya y se borra cuando se acaba la cuenta.
//   undo.remove({ title: 'Partido eliminado', detail: 'A vs B', hide, restore, commit: () => deleteMatch(id) })
//   // Algo que ya se guardó: deshacer vuelve a guardar lo de antes.
//   undo.done({ title: 'Jugador actualizado', detail: 'Número 12 → 7', revert: () => updatePlayer(id, before) })

const UndoContext = createContext<UndoQueue | null>(null)

const isEditable = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

export function UndoProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [queue] = useState(() => new UndoQueue({ onError: (m: string) => toast.error(m) }))
  const view = useSyncExternalStore(queue.subscribe, queue.getView, queue.getView)

  useEffect(() => {
    // Ctrl/⌘ + Z deshace mientras el aviso está visible (no dentro de un campo de texto).
    function onKey(e: KeyboardEvent) {
      if (!queue.waiting || e.key.toLowerCase() !== 'z' || e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey)) return
      if (isEditable(document.activeElement)) return
      e.preventDefault()
      queue.undo()
    }
    // Al ocultar o cerrar la pestaña, un borrado pendiente se hace en ese momento.
    function onHide() {
      if (document.visibilityState === 'hidden') queue.flush()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', queue.flush)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', queue.flush)
    }
  }, [queue])

  return (
    <UndoContext.Provider value={queue}>
      {children}
      {view && <UndoToast view={view} onUndo={queue.undo} onDismiss={queue.dismiss} onPause={queue.pause} onResume={queue.resume} />}
    </UndoContext.Provider>
  )
}

export function useUndo() {
  const ctx = useContext(UndoContext)
  if (!ctx) throw new Error('useUndo debe usarse dentro de <UndoProvider>')
  return ctx
}
