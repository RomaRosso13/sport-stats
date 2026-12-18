import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DONE_MS, UndoQueue } from '../undoQueue'

// Mejoras · B11 — Deshacer.

const flush = () => new Promise(r => setTimeout(r, 0))

describe('UndoQueue', () => {
  let errors: string[]
  let q: UndoQueue
  beforeEach(() => {
    vi.useFakeTimers()
    errors = []
    q = new UndoQueue({ onError: m => errors.push(m) })
  })
  afterEach(() => vi.useRealTimers())

  it('borrado: oculta al instante y borra hasta que se acaba la cuenta', async () => {
    const hide = vi.fn(), commit = vi.fn(() => Promise.resolve())
    q.remove({ title: 'Partido eliminado', hide, commit })
    expect(hide).toHaveBeenCalledOnce()
    expect(commit).not.toHaveBeenCalled()
    expect(q.getView()?.status).toBe('waiting')
    vi.advanceTimersByTime(7999)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledOnce()
    expect(q.getView()).toBeNull()
  })

  it('deshacer un borrado: no borra y vuelve a mostrar', async () => {
    const restore = vi.fn(), commit = vi.fn(() => Promise.resolve())
    q.remove({ title: 'x', restore, commit })
    await q.undo()
    expect(restore).toHaveBeenCalledOnce()
    expect(q.getView()?.status).toBe('done')
    vi.advanceTimersByTime(20000)
    expect(commit).not.toHaveBeenCalled()
    expect(q.getView()).toBeNull()
  })

  it('una nueva acción confirma el borrado anterior (uno a la vez)', () => {
    const c1 = vi.fn(() => Promise.resolve()), c2 = vi.fn(() => Promise.resolve())
    q.remove({ title: 'uno', commit: c1 })
    q.remove({ title: 'dos', commit: c2 })
    expect(c1).toHaveBeenCalledOnce()
    expect(c2).not.toHaveBeenCalled()
    expect(q.getView()?.title).toBe('dos')
  })

  it('si el borrado real falla: lo regresa y avisa', async () => {
    const restore = vi.fn()
    q.remove({ title: 'x', restore, commit: () => Promise.reject(new Error('sin red')) })
    q.dismiss()
    vi.useRealTimers()
    await flush()
    expect(restore).toHaveBeenCalledOnce()
    expect(errors[0]).toMatch(/sin red/)
  })

  it('pausa: la cuenta se detiene con el mouse encima', () => {
    const commit = vi.fn(() => Promise.resolve())
    q.remove({ title: 'x', commit })
    vi.advanceTimersByTime(5000)
    q.pause()
    vi.advanceTimersByTime(60000)
    expect(commit).not.toHaveBeenCalled()
    q.resume()
    vi.advanceTimersByTime(2999)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledOnce()
  })

  it('acción ya hecha: deshacer corre revert y avisa si falla', async () => {
    const revert = vi.fn(() => Promise.resolve()), onReverted = vi.fn()
    q.done({ title: 'Jugador actualizado', revert, onReverted })
    await q.undo()
    expect(revert).toHaveBeenCalledOnce()
    expect(onReverted).toHaveBeenCalledOnce()
    expect(q.getView()?.status).toBe('done')
    vi.advanceTimersByTime(DONE_MS)
    expect(q.getView()).toBeNull()

    q.done({ title: 'y', revert: () => Promise.reject(new Error('ya tiene partidos')) })
    await q.undo()
    expect(q.getView()?.status).toBe('failed')
    expect(q.getView()?.detail).toBe('ya tiene partidos')
  })

  it('flush confirma un borrado pendiente (al ocultar la pestaña)', () => {
    const commit = vi.fn(() => Promise.resolve())
    q.remove({ title: 'x', commit })
    q.flush()
    expect(commit).toHaveBeenCalledOnce()
    expect(q.getView()).toBeNull()
  })
})

describe('changeSummary', () => {
  it('una cosa: antes → después; varias: cuántas; ninguna: null', async () => {
    const { changeSummary } = await import('../undoQueue')
    expect(changeSummary([['Número', 12, 7], ['Nombre', 'Diego', 'Diego']])).toBe('Número 12 → 7')
    expect(changeSummary([['Número', 12, 7], ['Posición', 'QB', 'WR']])).toBe('2 cambios')
    expect(changeSummary([['Número', null, '']])).toBeNull()
  })
})

describe('reinsert', () => {
  it('regresa el elemento a su lugar y no lo duplica', async () => {
    const { reinsert } = await import('../undoQueue')
    const list = [{ id: 1 }, { id: 3 }]
    expect(reinsert(list, { id: 2 }, 1).map(x => x.id)).toEqual([1, 2, 3])
    expect(reinsert(list, { id: 1 }, 0)).toBe(list)
  })
})
