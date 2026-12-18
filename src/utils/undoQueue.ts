// Mejoras · B11 — Deshacer. Un solo aviso a la vez ("uno a la vez"):
//
// - remove(): la acción AÚN NO se hace. Se oculta en pantalla (hide) y el
//   borrado real (commit) corre cuando se acaba la cuenta. Deshacer solo
//   cancela y vuelve a mostrar (restore): no toca la base de datos.
// - done(): la acción YA se hizo (guardar, finalizar, importar). Deshacer
//   corre revert(), que vuelve a guardar lo de antes.
//
// Si llega otra acción mientras hay un aviso, la anterior se confirma
// (un borrado pendiente se ejecuta ya) y el aviso cambia al nuevo.
// No depende de React: el contexto (UndoContext) solo lo pinta.

export type UndoIcon = 'delete' | 'edit' | 'check'
export type UndoStatus = 'waiting' | 'undoing' | 'done' | 'failed'

type Base = {
  title: string
  detail?: string
  icon?: UndoIcon
  /** Segundos para deshacer. 8 por defecto (10 para borrados grandes). */
  seconds?: number
  /** Texto al deshacer con éxito. */
  doneTitle?: string
  doneDetail?: string
}

export type DeferredAction = Base & {
  /** Se llama al instante: quita el elemento de la pantalla. */
  hide?: () => void
  /** Deshacer (o falló el borrado): vuelve a mostrarlo. */
  restore?: () => void
  /** El borrado real. */
  commit: () => Promise<unknown>
  onCommitted?: () => void
  /** Mensaje si el borrado real falla (se muestra como error y se llama restore). */
  failMessage?: string
}

export type RevertAction = Base & {
  revert: () => Promise<unknown>
  onReverted?: () => void
}

export type UndoView = {
  id: number
  title: string
  detail?: string
  icon: UndoIcon
  seconds: number
  status: UndoStatus
  paused: boolean
}

type Entry =
  | { id: number; kind: 'deferred'; action: DeferredAction; view: UndoView }
  | { id: number; kind: 'revert'; action: RevertAction; view: UndoView }

type Options = {
  onError: (message: string) => void
}

export const DONE_MS = 2000
export const FAILED_MS = 6000

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e ?? ''))

export class UndoQueue {
  private current: Entry | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private remaining = 0
  private startedAt = 0
  private nextId = 1
  private listeners = new Set<() => void>()
  private snapshot: UndoView | null = null
  private opts: Options

  constructor(opts: Options) {
    this.opts = opts
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getView = () => this.snapshot

  /** Hay un borrado pendiente o una acción que se puede deshacer. */
  get waiting() {
    return this.current?.view.status === 'waiting'
  }

  remove = (action: DeferredAction) => {
    this.settle()
    const entry: Entry = { id: this.nextId++, kind: 'deferred', action, view: this.makeView(action, 'delete') }
    this.current = entry
    try { action.hide?.() } catch (e) { console.error(e) }
    this.start((action.seconds ?? 8) * 1000)
    this.emit()
  }

  done = (action: RevertAction) => {
    this.settle()
    this.current = { id: this.nextId++, kind: 'revert', action, view: this.makeView(action, 'check') }
    this.start((action.seconds ?? 8) * 1000)
    this.emit()
  }

  undo = async () => {
    const entry = this.current
    if (!entry || entry.view.status !== 'waiting') return
    this.clearTimer()
    if (entry.kind === 'deferred') {
      try { entry.action.restore?.() } catch (e) { console.error(e) }
      this.setStatus(entry, 'done', entry.action.doneTitle ?? 'Listo, se recuperó', entry.action.doneDetail)
      this.later(entry, DONE_MS)
      return
    }
    this.setStatus(entry, 'undoing', 'Deshaciendo…', entry.view.detail)
    try {
      await entry.action.revert()
      try { entry.action.onReverted?.() } catch (e) { console.error(e) }
      if (this.current !== entry) return
      this.setStatus(entry, 'done', entry.action.doneTitle ?? 'Listo, se deshizo', entry.action.doneDetail)
      this.later(entry, DONE_MS)
    } catch (e) {
      console.error(e)
      if (this.current !== entry) return
      this.setStatus(entry, 'failed', 'No se pudo deshacer', errText(e) || undefined)
      this.later(entry, FAILED_MS)
    }
  }

  /** Cerrar el aviso con la X: lo pendiente se confirma ya. */
  dismiss = () => {
    this.settle()
    this.emit()
  }

  /** Confirma un borrado pendiente sin cerrar nada más (al ocultar la pestaña). */
  flush = () => {
    const entry = this.current
    if (entry?.kind === 'deferred' && entry.view.status === 'waiting') {
      this.settle()
      this.emit()
    }
  }

  pause = () => {
    const entry = this.current
    if (!entry || entry.view.status !== 'waiting' || entry.view.paused) return
    this.clearTimer()
    this.remaining = Math.max(0, this.remaining - (Date.now() - this.startedAt))
    entry.view = { ...entry.view, paused: true }
    this.emit()
  }

  resume = () => {
    const entry = this.current
    if (!entry || entry.view.status !== 'waiting' || !entry.view.paused) return
    entry.view = { ...entry.view, paused: false }
    this.start(this.remaining)
    this.emit()
  }

  // ── internos ──

  private makeView(action: Base, icon: UndoIcon): UndoView {
    return { id: this.nextId, title: action.title, detail: action.detail, icon: action.icon ?? icon, seconds: action.seconds ?? 8, status: 'waiting', paused: false }
  }

  /** Cierra el aviso actual; si era un borrado pendiente, lo ejecuta. */
  private settle() {
    const entry = this.current
    this.clearTimer()
    this.current = null
    if (entry?.kind === 'deferred' && entry.view.status === 'waiting') this.commit(entry.action)
  }

  private commit(action: DeferredAction) {
    let p: Promise<unknown>
    try { p = action.commit() } catch (e) { p = Promise.reject(e) }
    p.then(
      () => { try { action.onCommitted?.() } catch (e) { console.error(e) } },
      e => {
        console.error(e)
        try { action.restore?.() } catch (err) { console.error(err) }
        const msg = errText(e)
        this.opts.onError(`${action.failMessage ?? 'No se pudo eliminar'}${msg ? `: ${msg}` : ''}`)
      }
    )
  }

  private start(ms: number) {
    this.clearTimer()
    this.remaining = ms
    this.startedAt = Date.now()
    const entry = this.current
    this.timer = setTimeout(() => {
      if (this.current !== entry) return
      this.settle()
      this.emit()
    }, ms)
  }

  private later(entry: Entry, ms: number) {
    this.clearTimer()
    this.timer = setTimeout(() => {
      if (this.current !== entry) return
      this.current = null
      this.emit()
    }, ms)
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private setStatus(entry: Entry, status: UndoStatus, title: string, detail?: string) {
    entry.view = { ...entry.view, status, title, detail, paused: false }
    this.emit()
  }

  private emit() {
    this.snapshot = this.current ? this.current.view : null
    this.listeners.forEach(fn => fn())
  }
}

/** Vuelve a poner un elemento en su lugar original (si no está ya). Para restore(). */
export function reinsert<T extends { id?: unknown }>(list: T[], item: T, index: number): T[] {
  if (list.some(x => x.id === item.id)) return list
  const next = list.slice()
  next.splice(Math.max(0, Math.min(index, next.length)), 0, item)
  return next
}

type Change = [label: string, before: unknown, after: unknown]
const shown = (v: unknown) => (v == null || v === '' ? '—' : String(v))

/** "Número 12 → 7" si cambió una cosa; "3 cambios" si fueron varias; null si nada. */
export function changeSummary(changes: Change[]): string | null {
  const real = changes.filter(([, a, b]) => shown(a) !== shown(b))
  if (!real.length) return null
  if (real.length === 1) {
    const [label, a, b] = real[0]
    return `${label} ${shown(a)} → ${shown(b)}`
  }
  return `${real.length} cambios`
}
