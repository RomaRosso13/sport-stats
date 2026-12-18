import { useCallback } from 'react'
import { useConfirm } from '../context/ConfirmContext'
import { logIneligibleOverride } from '../services/eligibility.service'
import { checksMatch } from '../utils/eligibility'
import type { EligMatch, PlayerEligibility } from '../utils/eligibility'
import { useEligibility } from './useEligibility'

// Mejoras · B7 — Al capturar un partido de playoff: marca "No elegible" y,
// antes de poner presente a alguien que no cumple, pide confirmar (no
// bloquea). Si se confirma, queda en la actividad de la liga.

type Id = number | string

export function describeIneligible(e: PlayerEligibility) {
  const lines: string[] = []
  if (e.suspension) lines.push(`Tiene ${e.suspension.left} partido${e.suspension.left === 1 ? '' : 's'} de suspensión por expulsión.`)
  if (e.needed && e.played < e.needed) lines.push(`Jugó ${e.played} de ${e.needed} partidos de temporada regular.`)
  if (e.late) lines.push('Se dio de alta en el roster después de la fecha límite.')
  return lines
}

export function shortIneligible(e: PlayerEligibility) {
  if (e.suspension) return 'No elegible · suspendido'
  if (e.needed && e.played < e.needed) return `No elegible · ${e.played} de ${e.needed} partidos`
  if (e.late) return 'No elegible · alta tardía'
  return 'No elegible'
}

export function useEligibilityGuard(categoryId: Id | null | undefined, rules: unknown) {
  const confirm = useConfirm()
  const elig = useEligibility(categoryId, rules)

  /** null = elegible (o el partido no es de playoffs / no hay reglas). */
  const check = useCallback((match: EligMatch | null | undefined, playerId: Id, teamId: Id) => {
    if (!match || !checksMatch(match)) return null
    const e = elig.evaluate(playerId, teamId, match.id)
    return e && e.status !== 'ok' ? e : null
  }, [elig])

  const allow = useCallback(async (match: EligMatch | null | undefined, player: { id: Id; name: string }, teamId: Id) => {
    const e = check(match, player.id, teamId)
    if (!e || !match) return true
    const lines = describeIneligible(e)
    const ok = await confirm({
      eyebrow: 'No elegible',
      title: `¿Registrar a ${player.name} de todos modos?`,
      message: [...lines, 'Si hubo un acuerdo, regístralo. Queda anotado en la actividad de la liga.'].join(' '),
      confirmLabel: 'Sí, registrar',
      cancelLabel: 'No, dejarlo fuera',
      danger: true
    })
    if (ok) logIneligibleOverride(match.id, player.id, lines.join(' ') || 'no cumple').catch(err => console.error(err))
    return ok
  }, [check, confirm])

  return { check, allow, enabled: elig.enabled }
}
