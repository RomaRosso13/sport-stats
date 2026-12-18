import { describe, expect, it } from 'vitest'

import { getStatKeys, getStatLabels, getStatShort, getStatSide, normalizeStatsConfig } from '../../constants/statFields'

describe('estadísticas configurables', () => {
  it('sin configuración: las 4 de siempre', () => {
    expect(getStatKeys(null)).toEqual(['touchdown', 'touchdown_pass', 'sacks', 'interceptions'])
    expect(getStatLabels({}).custom_1).toBe('Estadística 1')
  })

  it('apaga y agrega propias', () => {
    const league = {
      stat_label_touchdown: 'Anotaciones',
      stats_config: { off: ['sacks'], custom: [{ key: 'custom_2', label: 'Flags jaladas', short: 'Flags', side: 'defensa' }] }
    }
    expect(getStatKeys(league)).toEqual(['touchdown', 'touchdown_pass', 'interceptions', 'custom_2'])
    expect(getStatLabels(league).custom_2).toBe('Flags jaladas')
    expect(getStatLabels(league).touchdown).toBe('Anotaciones')
    expect(getStatShort(league).custom_2).toBe('Flags')
    expect(getStatShort(league).touchdown).toBe('TD')
    expect(getStatSide(league, 'custom_2')).toBe('defensa')
    expect(getStatSide(league, 'touchdown')).toBe('ofensa')
  })

  it('limpia basura y nunca deja la liga sin estadísticas', () => {
    expect(normalizeStatsConfig({ off: ['x', 'sacks'], custom: [{ key: 'custom_9', label: 'a' }, { key: 'custom_1', label: '  ' }] }))
      .toEqual({ off: ['sacks'], custom: [] })
    expect(normalizeStatsConfig({ off: ['touchdown', 'touchdown_pass', 'sacks', 'interceptions'] })).toEqual({ off: [], custom: [] })
    expect(getStatKeys({ stats_config: { off: ['touchdown', 'touchdown_pass', 'sacks', 'interceptions'], custom: [{ key: 'custom_1', label: 'Flags' }] } }))
      .toEqual(['custom_1'])
  })
})
