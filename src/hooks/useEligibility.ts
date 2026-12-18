import { useCallback, useEffect, useMemo, useState } from 'react'
import { getEligibilityData } from '../services/eligibility.service'
import { evaluatePlayer, expulsionsByPlayer, hasAnyRule, normalizeRules } from '../utils/eligibility'
import type { EligContext, PlayerEligibility } from '../utils/eligibility'

// Mejoras · B7 — Carga lo necesario de UNA categoría y calcula la
// elegibilidad. Si la liga no tiene reglas prendidas no carga nada.

type Data = Awaited<ReturnType<typeof getEligibilityData>>
type Team = { id: number | string; name: string; primary_color?: string | null; Player?: { id: number | string; name: string; number?: number | string | null; active?: boolean | null }[] }

export function useEligibility(categoryId: number | string | null | undefined, rawRules: unknown) {
  const rules = useMemo(() => normalizeRules(rawRules), [rawRules])
  const enabled = hasAnyRule(rules) && categoryId != null
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    getEligibilityData(categoryId)
      .then(d => { if (alive) { setData(d); setError('') } })
      .catch(err => { if (alive) setError(err.message || 'No se pudo calcular la elegibilidad') })
    return () => { alive = false }
  }, [enabled, categoryId, tick])

  const ctx = useMemo<EligContext | null>(() => data && ({
    rules,
    matches: data.matches,
    attendance: data.attendance,
    expulsions: expulsionsByPlayer(data.sanctions),
    pardons: new Set(data.pardons.map((p: { match_id: number; player_id: number }) => `${p.match_id}:${p.player_id}`))
  }), [data, rules])

  const evaluate = useCallback((playerId: number | string, teamId: number | string, forMatchId?: number | string): PlayerEligibility | null => {
    if (!ctx || !data) return null
    return evaluatePlayer(ctx, { id: playerId, created_at: data.registeredAt[String(playerId)] ?? null }, teamId, forMatchId)
  }, [ctx, data])

  const reload = useCallback(() => setTick(t => t + 1), [])

  return {
    enabled,
    rules,
    loading: enabled && !data && !error,
    error,
    teams: (data?.teams || []) as Team[],
    matches: data?.matches || [],
    evaluate,
    reload
  }
}
