import { describe, expect, it } from 'vitest'
import { latestSeasonFor, pickSavedSeason, seasonMeta } from '../seasonNav'

const seasons = [
  { id: 1, name: 'Primavera 2026', created_at: '2026-02-01' },
  { id: 2, name: 'Sabatino 2026', circuit: 'Sabatino', created_at: '2026-03-01' },
  { id: 3, name: 'Otoño 2026', created_at: '2026-08-01' }
]

describe('seasonNav', () => {
  it('la actual es la más reciente del mismo circuito', () => {
    expect(latestSeasonFor(seasons[0], seasons)?.id).toBe(3)
    expect(latestSeasonFor(seasons[1], seasons)?.id).toBe(2)
    expect(seasonMeta(seasons[0], seasons).isLatest).toBe(false)
    expect(seasonMeta(seasons[1], seasons).isLatest).toBe(true)
    expect(seasonMeta(seasons[2], seasons).isLatest).toBe(true)
  })

  it('recupera la temporada guardada aunque el id venga como texto', () => {
    expect(pickSavedSeason(seasons, '3')?.name).toBe('Otoño 2026')
    expect(pickSavedSeason(seasons, '99')).toBeUndefined()
    expect(pickSavedSeason(seasons, null)).toBeUndefined()
  })
})
