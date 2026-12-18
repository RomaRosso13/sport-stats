import { describe, expect, it } from 'vitest'
import { classifyDevice, classifySource, hitForPath, isBot, percentChange, roleForTracking } from '../analytics'

// Mejoras · E3 — Analítica propia.

describe('classifySource', () => {
  it('usa utm_source o ref antes que el referrer', () => {
    expect(classifySource('https://www.google.com/', '?utm_source=whatsapp', 'flagstats.mx')).toBe('whatsapp')
    expect(classifySource('', '?ref=ig', 'flagstats.mx')).toBe('instagram')
    expect(classifySource('', '?utm_source=boletin', 'flagstats.mx')).toBe('otro')
  })
  it('reconoce redes por el dominio que lo mandó', () => {
    expect(classifySource('https://l.instagram.com/', '', 'flagstats.mx')).toBe('instagram')
    expect(classifySource('https://lm.facebook.com/l.php', '', 'flagstats.mx')).toBe('facebook')
    expect(classifySource('https://www.google.com.mx/', '', 'flagstats.mx')).toBe('google')
    expect(classifySource('https://t.co/abc', '', 'flagstats.mx')).toBe('x')
    expect(classifySource('https://web.whatsapp.com/', '', 'flagstats.mx')).toBe('whatsapp')
  })
  it('sin referrer o desde el mismo sitio es directo', () => {
    expect(classifySource('', '', 'flagstats.mx')).toBe('directo')
    expect(classifySource('https://flagstats.mx/liga/tabla', '', 'flagstats.mx')).toBe('directo')
    expect(classifySource('https://blog.ejemplo.com/', '', 'flagstats.mx')).toBe('otro')
  })
})

describe('classifyDevice / isBot', () => {
  it('celular, tableta o computadora', () => {
    expect(classifyDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe('celular')
    expect(classifyDevice('Mozilla/5.0 (Linux; Android 14; SM-S918B) Mobile Safari/537.36')).toBe('celular')
    expect(classifyDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('tableta')
    expect(classifyDevice('Mozilla/5.0 (Linux; Android 13; SM-X200) Safari/537.36')).toBe('tableta')
    expect(classifyDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15')).toBe('computadora')
  })
  it('no cuenta robots ni vistas previas de enlaces', () => {
    expect(isBot('Googlebot/2.1')).toBe(true)
    expect(isBot('WhatsApp/2.23.20.0 A')).toBe(true)
    expect(isBot('Mozilla/5.0 (iPhone) Mobile')).toBe(false)
  })
})

describe('hitForPath', () => {
  it('páginas públicas y fichas con su id', () => {
    expect(hitForPath('/')).toEqual({ kind: 'view', page: 'inicio' })
    expect(hitForPath('/tabla')).toEqual({ kind: 'view', page: 'tabla' })
    expect(hitForPath('/results')).toEqual({ kind: 'view', page: 'resultados' })
    expect(hitForPath('/partido/12')).toEqual({ kind: 'view', page: 'partido', entity_type: 'match', entity_id: 12 })
    expect(hitForPath('/equipos/7')).toEqual({ kind: 'view', page: 'equipo', entity_type: 'team', entity_id: 7 })
    expect(hitForPath('/jugadores/3?x=1')).toEqual({ kind: 'view', page: 'jugador', entity_type: 'player', entity_id: 3 })
    expect(hitForPath('/cosa-rara')).toEqual({ kind: 'view', page: 'otra' })
  })
  it('admin: cada pantalla es una función; la analítica no se cuenta', () => {
    expect(hitForPath('/admin/cancha')).toEqual({ kind: 'action', page: 'field_mode' })
    expect(hitForPath('/admin')).toEqual({ kind: 'action', page: 'panel' })
    expect(hitForPath('/admin/analitica')).toBeNull()
  })
})

describe('roleForTracking / percentChange', () => {
  it('traduce roles y calcula el cambio', () => {
    expect(roleForTracking('Referi')).toBe('referee')
    expect(roleForTracking(null)).toBe('fan')
    expect(percentChange(118, 100)).toBe(18)
    expect(percentChange(5, 0)).toBeNull()
  })
})
