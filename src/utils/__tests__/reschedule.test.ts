import { describe, expect, it } from 'vitest'
import { addDays, forfeitText, forfeitWinner, matchIncident, playDate, reasonLabel, rescheduleChecks, shiftPlan } from '../reschedule'

const J = [
  { key: 'j4', date: '2027-04-05' },
  { key: 'j5', date: '2027-04-12' },
  { key: 'j6', date: '2027-04-19' },
  { key: 'j7', date: '2027-04-26' },
  { key: 'j8', date: '2027-05-03' },
  { key: 'semi', date: '2027-05-10' }
]

describe('shiftPlan', () => {
  it('una semana: mueve la jornada y las siguientes', () => {
    const plan = shiftPlan(J, 'j5', { weeks: 1 })
    expect(plan.map(s => s.key)).toEqual(['j5', 'j6', 'j7', 'j8', 'semi'])
    expect(plan[0]).toEqual({ key: 'j5', from: '2027-04-12', to: '2027-04-19' })
    expect(plan[4].to).toBe('2027-05-17')
  })

  it('salta fechas sin encimar jornadas (como la maqueta)', () => {
    const plan = shiftPlan(J, 'j5', { weeks: 1 }, ['2027-05-03'])
    expect(plan.map(s => s.to)).toEqual(['2027-04-19', '2027-04-26', '2027-05-10', '2027-05-17', '2027-05-24'])
  })

  it('a una fecha específica', () => {
    const plan = shiftPlan(J, 'j7', { toDate: '2027-05-10' })
    expect(plan.map(s => s.to)).toEqual(['2027-05-10', '2027-05-17', '2027-05-24'])
  })

  it('no mueve hacia atrás ni jornadas desconocidas', () => {
    expect(shiftPlan(J, 'j5', { toDate: '2027-04-01' })).toEqual([])
    expect(shiftPlan(J, 'nope', { weeks: 1 })).toEqual([])
  })

  it('addDays cruza de mes y año', () => {
    expect(addDays('2027-12-28', 7)).toBe('2028-01-04')
  })
})

describe('incidentes', () => {
  const base = { id: 1, local_team: { id: 1, name: 'Águilas' }, visit_team: { id: 2, name: 'Rayos' } }
  it('estado del partido', () => {
    expect(matchIncident({ ...base, status: 'Pospuesto' })).toBe('pospuesto')
    expect(matchIncident({ ...base, status: 'Pendiente', original_date: '2027-04-12' })).toBe('reprogramado')
    expect(matchIncident({ ...base, status: 'Terminado', forfeit: 'local' })).toBe('forfeit')
    expect(matchIncident({ ...base, status: 'Terminado', original_date: '2027-04-12' })).toBe(null)
  })
  it('texto y ganador del forfeit', () => {
    expect(forfeitText({ ...base, forfeit: 'local' })).toBe('Águilas no se presentó')
    expect(forfeitText({ ...base, forfeit: 'both' })).toBe('Ninguno se presentó')
    expect(forfeitWinner({ ...base, forfeit: 'local' })?.name).toBe('Rayos')
    expect(forfeitWinner({ ...base, forfeit: 'both' })).toBe(null)
    expect(reasonLabel('acuerdo')).toBe('Acuerdo entre equipos')
  })
  it('fecha de juego', () => {
    expect(playDate({ date: '2027-04-19' }, '2027-04-12')).toBe('2027-04-19')
    expect(playDate({ date: null }, '2027-04-12')).toBe('2027-04-12')
  })
})

describe('rescheduleChecks', () => {
  const match = { id: 9, local_team_id: 1, visit_team_id: 2, local_team: { id: 1, name: 'Halcones' }, visit_team: { id: 2, name: 'Toros' } }
  const others = [
    { id: 1, date: '2027-04-19', hour: '19:00:00', field_id: 1, local_team_id: 2, visit_team_id: 5, status: 'Pendiente' },
    { id: 2, date: '2027-04-19', hour: '21:00:00', field_id: 1, local_team_id: 7, visit_team_id: 8, status: 'Pendiente' },
    { id: 3, date: '2027-04-19', hour: '21:00:00', field_id: 2, local_team_id: 1, visit_team_id: 6, status: 'Pospuesto' }
  ]
  it('detecta cancha ocupada y doble partido', () => {
    const c = rescheduleChecks(match, { date: '2027-04-19', hour: '21:00', fieldId: 1, fieldName: 'Cancha 1' }, others)
    expect(c[0]).toEqual({ ok: false, text: 'Cancha 1 ya tiene partido a las 21:00' })
    expect(c[1].ok).toBe(true) // el de Halcones está pospuesto: no cuenta
    expect(c[2]).toEqual({ ok: false, text: 'Toros ya juega esa noche a las 19:00 (doble partido)' })
  })
  it('todo libre', () => {
    const c = rescheduleChecks(match, { date: '2027-04-26', hour: '21:00', fieldId: 2, fieldName: 'Cancha 2' }, others)
    expect(c.every(x => x.ok)).toBe(true)
  })
})
