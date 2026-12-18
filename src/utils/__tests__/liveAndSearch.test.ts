import { describe, expect, it } from 'vitest'
import { isMatchLive, LIVE_WINDOW_MS } from '../liveMatch'
import { highlightParts, normalizeText, scoreText, splitVersus, tokenize } from '../searchIndex'
import { orderByAttendance } from '../fieldRoster'

describe('isMatchLive', () => {
  const now = Date.parse('2026-12-17T18:00:00Z')
  const since = (msAgo: number) => new Date(now - msAgo).toISOString()

  it('en vivo: iniciado, Pendiente y dentro de la ventana', () => {
    expect(isMatchLive({ status: 'Pendiente', live_since: since(60_000) }, now)).toBe(true)
  })
  it('no en vivo si no se inició, ya se envió/terminó o pasó la ventana', () => {
    expect(isMatchLive({ status: 'Pendiente', live_since: null }, now)).toBe(false)
    expect(isMatchLive({ status: 'Por aprobar', live_since: since(60_000) }, now)).toBe(false)
    expect(isMatchLive({ status: 'Terminado', live_since: since(60_000) }, now)).toBe(false)
    expect(isMatchLive({ status: 'Pendiente', live_since: since(LIVE_WINDOW_MS + 1) }, now)).toBe(false)
    expect(isMatchLive({ status: 'Pendiente', live_since: 'no-es-fecha' }, now)).toBe(false)
    expect(isMatchLive(null, now)).toBe(false)
  })
})

describe('búsqueda', () => {
  it('normaliza acentos, mayúsculas y espacios', () => {
    expect(normalizeText('  Águilas   DORÁDAS ')).toBe('aguilas doradas')
    expect(tokenize('¿Toros #12?')).toEqual(['toros', '12'])
  })
  it('exacto > empieza con > inicio de palabra > dentro; todos los tokens deben coincidir', () => {
    const t = tokenize('toro')
    expect(scoreText('Toro', t)).toBeGreaterThan(scoreText('Toros', t))
    expect(scoreText('Toros', t)).toBeGreaterThan(scoreText('Los Toros', t))
    expect(scoreText('Los Toros', t)).toBeGreaterThan(scoreText('Matatoros', t))
    expect(scoreText('Toros', tokenize('toros norte'))).toBe(0)
    expect(scoreText('Ana', tokenize('ra'))).toBe(0)
  })
  it('textos extra cuentan menos que el principal', () => {
    const t = tokenize('toros')
    expect(scoreText('Toros', t)).toBeGreaterThan(scoreText('Juan Pérez', t, ['Toros']))
    expect(scoreText('Juan Pérez', t, ['Toros'])).toBeGreaterThan(0)
  })
  it('resalta sin importar acentos', () => {
    expect(highlightParts('Águilas', ['agui'])).toEqual([{ text: 'Águi', hit: true }, { text: 'las', hit: false }])
  })
  it('detecta "A vs B"', () => {
    expect(splitVersus('Toros vs Águilas')).toEqual(['toros', 'aguilas'])
    expect(splitVersus('toros contra aguilas')).toEqual(['toros', 'aguilas'])
    expect(splitVersus('toros')).toBeNull()
  })
})

describe('modo cancha · orden de jugadores', () => {
  it('presentes primero, luego sin marcar, ausentes al final; por número dentro', () => {
    const players = [
      { id: 1, name: 'a', number: 9 }, { id: 2, name: 'b', number: 3 },
      { id: 3, name: 'c', number: 1 }, { id: 4, name: 'd', number: 5 }, { id: 5, name: 'e', number: null }
    ]
    const out = orderByAttendance(players, { 1: true, 2: true, 3: false })
    expect(out.map(p => p.id)).toEqual([2, 1, 4, 5, 3])
  })
})
