import { describe, expect, it } from 'vitest'
import {
  duplicateNumbers, fieldsOf, isFull, playersElsewhere, sessionFromHash, sessionHash, similarTeams, spotsLabel, teamKey
} from '../registration'

describe('inscripción en línea', () => {
  it('lugares por categoría', () => {
    expect(isFull({ slots: 10, taken: 10 })).toBe(true)
    expect(isFull({ slots: null, taken: 50 })).toBe(false)
    expect(spotsLabel({ slots: 12, taken: 9 })).toBe('3 lugares')
    expect(spotsLabel({ slots: 12, taken: 11 })).toBe('1 lugar')
    expect(spotsLabel({ slots: 8, taken: 8 })).toBe('Llena · lista de espera')
    expect(spotsLabel({ slots: null, taken: 3 })).toBe('Sin límite')
  })

  it('campos con valores por defecto', () => {
    expect(fieldsOf(null)).toEqual({ number: true, position: true, birthdate: false, phone: false })
    expect(fieldsOf({ birthdate: true }).birthdate).toBe(true)
  })

  it('la llave del capitán va y viene en el #', () => {
    const s = { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', token: 'a'.repeat(64) }
    expect(sessionFromHash(sessionHash(s))).toEqual(s)
    expect(sessionFromHash('#basura')).toBeNull()
    expect(sessionFromHash('')).toBeNull()
  })

  it('números repetidos', () => {
    const dup = duplicateNumbers([
      { name: 'Iván', number: 12 }, { name: 'Jorge', number: 12 }, { name: 'Raúl', number: 23 }, { name: 'Sin', number: null }
    ])
    expect(dup).toEqual([{ number: 12, names: ['Iván', 'Jorge'] }])
  })

  it('nombres de equipo parecidos', () => {
    expect(teamKey('Los Halcones FC')).toBe('halcones')
    const others = [{ id: 1, name: 'Halcones' }, { id: 2, name: 'Coyotes' }, { id: 3, name: 'Águilas' }]
    expect(similarTeams('Halcones FC', others).map(t => t.id)).toEqual([1])
    expect(similarTeams('aguilas', others).map(t => t.id)).toEqual([3])
    expect(similarTeams('Panteras', others)).toEqual([])
  })

  it('jugadores que ya están en otro equipo', () => {
    const found = playersElsewhere(
      [{ id: 'a', name: 'Kevin Ortiz' }, { id: 'b', name: 'Hugo Lara' }],
      [{ teamName: 'Halcones', players: [{ name: 'kevin  ortiz' }] }]
    )
    expect(found).toEqual([{ id: 'a', name: 'Kevin Ortiz', teamName: 'Halcones' }])
  })
})
