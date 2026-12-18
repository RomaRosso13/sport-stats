import { describe, expect, it } from 'vitest'
import { findColumns, parseHexColor, planImport, planLabel } from '../teamImport'

// Mejoras · B8 — Importar equipos desde Excel.

const H = ['Equipo', 'Número', 'Jugador', 'Posición', 'Color del equipo']

describe('findColumns', () => {
  it('acepta sinónimos, acentos y cualquier orden', () => {
    const { cols, missing } = findColumns(['Nombre', 'Dorsal', 'EQUIPO', 'Pos.'])
    expect(missing).toEqual([])
    expect(cols).toMatchObject({ player: 0, number: 1, team: 2, position: 3 })
  })
  it('avisa qué columnas obligatorias faltan', () => {
    expect(findColumns(['Número', 'Posición']).missing).toEqual(['Equipo', 'Jugador'])
  })
})

describe('parseHexColor', () => {
  it('normaliza con o sin #, corto o largo', () => {
    expect(parseHexColor('c2410c')).toBe('#C2410C')
    expect(parseHexColor('#abc')).toBe('#AABBCC')
    expect(parseHexColor('rojo')).toBeNull()
  })
})

describe('planImport', () => {
  it('agrupa por equipo y cuenta lo que se crea', () => {
    const plan = planImport([
      H,
      ['Halcones', 12, 'Diego', 'QB', '#C2410C'],
      ['halcones ', 7, 'Luis', 'WR', null],
      ['Lobos', 1, 'Mario', null, null],
      [null, null, null, null, null]
    ], [])
    expect(plan.read).toBe(3)
    expect(plan.teams.map(t => [t.name, t.rows.length, t.color])).toEqual([['Halcones', 2, '#C2410C'], ['Lobos', 1, null]])
    expect(plan.newTeams).toBe(2)
    expect(plan.players).toBe(3)
    expect(planLabel(plan)).toBe('Crear 2 equipos y 3 jugadores')
  })

  it('número repetido o inválido: se crea sin número; sin nombre o sin equipo: se omite', () => {
    const plan = planImport([
      H,
      ['Halcones', 7, 'Luis', null, null],
      ['Halcones', 7, 'Andrés', null, null],
      ['Halcones', 'siete', 'Iván', null, null],
      ['Halcones', 23, '', null, null],
      ['', 4, 'Suelto', null, null]
    ], [])
    const rows = plan.teams[0].rows
    expect(rows.map(r => r.status)).toEqual(['ok', 'warn', 'warn', 'skip'])
    expect(rows[1].number).toBeNull()
    expect(plan.loose).toHaveLength(1)
    expect(plan.players).toBe(3)
    expect(plan.skipped).toBe(2)
  })

  it('equipo existente: suma jugadores, omite los que ya están y respeta sus números', () => {
    const existing = [{ id: 9, name: 'Toros del Norte', Player: [{ name: 'Óscar Vega', number: 10, active: true }] }]
    const plan = planImport([
      H,
      ['toros del norte', 3, 'oscar vega', null, null],
      ['Toros del Norte', 10, 'Nuevo', null, '#000000']
    ], existing)
    const t = plan.teams[0]
    expect(t.existingId).toBe(9)
    expect(t.color).toBeNull()
    expect(t.rows.map(r => r.status)).toEqual(['skip', 'warn'])
    expect(plan.newTeams).toBe(0)
    expect(plan.existingTeams).toBe(1)
  })

  it('jugador repetido en el mismo archivo se omite la segunda vez', () => {
    const plan = planImport([H, ['A', 1, 'Ana', null, null], ['A', 2, 'ana', null, null]], [])
    expect(plan.teams[0].rows[1].note).toMatch(/Repetido en el archivo/)
  })

  it('franquicia existente: no se tocan sus jugadores', () => {
    const plan = planImport([H, ['F', 1, 'Ana', null, null]], [{ id: 1, name: 'F', franchise_id: 5, Player: [] }])
    expect(plan.teams[0].rows[0].status).toBe('skip')
    expect(plan.players).toBe(0)
  })

  it('sin columnas obligatorias: error claro', () => {
    expect(() => planImport([['Nombre del club', 'Dorsal']], [])).toThrow(/Equipo/)
  })
})
