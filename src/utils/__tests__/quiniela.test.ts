import { describe, expect, it } from 'vitest'

import { crowdShare, isEligible, isLocked, jornadaStart, kickoff, nicknameError, pickOutcome, scoreGap, summarize, winnerOf } from '../quiniela'

const T = (d: string, h: string) => new Date(`${d}T${h}:00`).getTime()

describe('quiniela', () => {
  it('solo partidos de temporada regular, y playoffs si la liga quiere', () => {
    expect(isEligible({ id: 1, type: 'Scrimmage' }, true)).toBe(false)
    expect(isEligible({ id: 1, type: 'Final' }, false)).toBe(false)
    expect(isEligible({ id: 1, type: 'Final' }, true)).toBe(true)
    expect(isEligible({ id: 1 }, false)).toBe(true)
  })

  it('se cierra a la hora del partido, en vivo o con resultado', () => {
    const m = { id: 1, status: 'Pendiente', date: '2027-04-19', hour: '20:00:00' }
    expect(isLocked(m, T('2027-04-19', '19:59'))).toBe(false)
    expect(isLocked(m, T('2027-04-19', '20:00'))).toBe(true)
    expect(isLocked({ ...m, live_since: '2027-04-19T01:00:00Z' }, T('2027-04-18', '10:00'))).toBe(true)
    expect(isLocked({ ...m, status: 'Por aprobar' }, T('2027-04-18', '10:00'))).toBe(true)
  })

  it('un pospuesto sigue abierto aunque ya pasó su hora', () => {
    expect(isLocked({ id: 1, status: 'Pospuesto', date: '2027-04-12', hour: '20:00' }, T('2027-04-15', '10:00'))).toBe(false)
  })

  it('al empezar la jornada: todos se cierran con el primer partido de la noche', () => {
    const ms = [
      { id: 1, date: '2027-04-19', hour: '21:00' },
      { id: 2, date: '2027-04-19', hour: '19:00' },
      { id: 3, date: '2027-04-26', hour: '18:00' } // reprogramado a otra noche
    ]
    const start = jornadaStart(ms, '2027-04-19')
    expect(start).toBe(kickoff('2027-04-19', '19:00'))
    expect(isLocked({ id: 1, status: 'Pendiente', date: '2027-04-19', hour: '21:00' }, T('2027-04-19', '19:30'), start)).toBe(true)
  })

  it('ganador: empate y "nadie se presentó" no dan punto; forfeit normal sí', () => {
    expect(winnerOf({ id: 1, status: 'Terminado', local_points: 21, visit_points: 14 })).toBe('local')
    expect(winnerOf({ id: 1, status: 'Terminado', local_points: 14, visit_points: 14 })).toBe(null)
    expect(winnerOf({ id: 1, status: 'Terminado', forfeit: 'both', local_points: 0, visit_points: 0 })).toBe(null)
    expect(winnerOf({ id: 1, status: 'Terminado', forfeit: 'local', local_points: 0, visit_points: 6 })).toBe('visit')
    expect(winnerOf({ id: 1, status: 'Pendiente' })).toBe(null)
  })

  it('aciertos, fallos y marcador cercano', () => {
    const m = { id: 1, status: 'Terminado', local_points: 28, visit_points: 14 }
    expect(pickOutcome(m, { pick: 'local' })).toBe('hit')
    expect(pickOutcome(m, { pick: 'visit' })).toBe('miss')
    expect(pickOutcome({ id: 2, status: 'Pendiente' }, { pick: 'visit' })).toBe('pending')
    expect(scoreGap(m, { pick: 'local', local_score: 27, visit_score: 13 })).toBe(2)
    expect(scoreGap(m, { pick: 'local' })).toBe(null)
    expect(scoreGap({ ...m, forfeit: 'visit' }, { pick: 'local', local_score: 6, visit_score: 0 })).toBe(null)
  })

  it('resume la jornada sin contar empates', () => {
    const ms = [
      { id: 1, status: 'Terminado', local_points: 28, visit_points: 14 },
      { id: 2, status: 'Terminado', local_points: 7, visit_points: 7 },
      { id: 3, status: 'Terminado', local_points: 0, visit_points: 6, forfeit: 'local' },
      { id: 4, status: 'Pospuesto' }
    ]
    expect(summarize(ms, { 1: { pick: 'local' }, 2: { pick: 'local' }, 3: { pick: 'local' }, 4: { pick: 'visit' } })).toEqual({ hits: 1, decided: 2 })
  })

  it('porcentaje de la gente y apodos', () => {
    expect(crowdShare(31, 19)).toEqual({ local: 62, visit: 38, total: 50 })
    expect(crowdShare(0, 0)).toBe(null)
    expect(nicknameError('ab')).toBeTruthy()
    expect(nicknameError('El Profe_23')).toBe(null)
    expect(nicknameError('hola<script>')).toBeTruthy()
  })
})
