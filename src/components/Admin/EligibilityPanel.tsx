import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Button, Toggle } from '../ui'
import { useEligibility } from '../../hooks/useEligibility'
import { setSuspensionPardon } from '../../services/eligibility.service'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { STATUS_LABEL, rulesSummary } from '../../utils/eligibility'
import type { PlayerEligibility } from '../../utils/eligibility'
import { shortPlayDate } from '../../utils/reschedule'
import './EligibilityPanel.css'

// Mejoras · B7 — "¿Quién puede jugar los playoffs?" (maqueta "Lista de
// elegibles"). El admin ve todos los equipos y puede perdonar una
// suspensión; el coach solo sus equipos y sin perdonar.

type Id = number | string

function EligibilityPanel({ categoryId, rules: rawRules, onlyTeamIds, canPardon = false }: {
  categoryId: Id
  rules: unknown
  onlyTeamIds?: Id[]
  canPardon?: boolean
}) {
  const confirm = useConfirm()
  const toast = useToast()
  const elig = useEligibility(categoryId, rawRules)
  const { evaluate } = elig
  const [teamId, setTeamId] = useState<string | null>(null)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const teams = useMemo(() => {
    const only = onlyTeamIds?.map(String)
    return elig.teams
      .filter(t => !only || only.includes(String(t.id)))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [elig.teams, onlyTeamIds])

  const rowsByTeam = useMemo(() => new Map(teams.map(t => {
    const rows = (t.Player || [])
      .filter(p => p.active !== false)
      .map(p => ({ player: p, e: evaluate(p.id, t.id) as PlayerEligibility }))
      .filter(r => r.e)
      .sort((a, b) => Number(a.player.number ?? 999) - Number(b.player.number ?? 999))
    return [String(t.id), rows]
  })), [teams, evaluate])

  if (!elig.enabled) return <p className="cfg-help">Tu liga no tiene reglas de elegibilidad. Se activan en Configuración → Playoffs.</p>
  if (elig.error) return <p className="modal-error">{elig.error}</p>
  if (elig.loading) return <p className="cfg-help">Calculando…</p>
  if (!teams.length) return <p className="cfg-help">No hay equipos en esta categoría.</p>

  const team = teams.find(t => String(t.id) === teamId) || teams[0]
  const rows = rowsByTeam.get(String(team.id)) || []
  const count = (s: PlayerEligibility['status']) => rows.filter(r => r.e.status === s).length
  const issuesOf = (id: Id) => (rowsByTeam.get(String(id)) || []).filter(r => r.e.status !== 'ok').length
  const shown = onlyIssues ? rows.filter(r => r.e.status !== 'ok') : rows
  const regularLeft = rows[0]?.e.remaining ?? 0
  const matchName = (id: Id) => {
    const m = elig.matches.find((x: { id: Id }) => String(x.id) === String(id)) as { date?: string } | undefined
    return m?.date ? shortPlayDate(m.date) : 'un partido'
  }

  async function pardon(playerName: string, playerId: Id, matchId: Id) {
    const ok = await confirm({
      title: `¿Perdonar la suspensión de ${playerName}?`,
      message: 'Podrá jugar el siguiente partido. Queda anotado en la actividad de la liga.',
      confirmLabel: 'Perdonar'
    })
    if (!ok) return
    try {
      setBusy(String(playerId))
      await setSuspensionPardon(matchId, playerId, true)
      toast.success(`${playerName} ya puede jugar`)
      elig.reload()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="elg">
      <p className="elg-rules">Reglas: <b>{rulesSummary(elig.rules)}</b></p>

      {teams.length > 1 && (
        <div className="elg-teams" role="group" aria-label="Equipo">
          {teams.map(t => {
            const n = issuesOf(t.id)
            const on = String(t.id) === String(team.id)
            return (
              <button key={t.id} type="button" className={`elg-chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => setTeamId(String(t.id))}>
                {t.name}{n > 0 && <span className="elg-chip-n">{n}</span>}
              </button>
            )
          })}
        </div>
      )}

      <div className="elg-cards">
        <div className="elg-card"><span>Elegibles</span><b>{count('ok')}</b><small>de {rows.length}</small></div>
        <div className="elg-card is-risk"><span>En riesgo</span><b>{count('risk')}</b><small>{regularLeft ? `quedan ${regularLeft} partido${regularLeft === 1 ? '' : 's'}` : 'ya no quedan partidos'}</small></div>
        <div className="elg-card is-out"><span>No elegibles</span><b>{count('out')}</b><small>&nbsp;</small></div>
      </div>

      <Toggle checked={onlyIssues} onChange={setOnlyIssues} label="Solo los que no cumplen" className="elg-filter" />

      {shown.length === 0 ? (
        <p className="cfg-help">{onlyIssues ? 'Todos cumplen.' : 'Sin jugadores activos.'}</p>
      ) : (
        <div className="elg-table-wrap">
          <table className="elg-table">
            <thead>
              <tr>
                <th scope="col">Jugador</th>
                {elig.rules.minGames.on && <th scope="col">Partidos</th>}
                {elig.rules.suspension.on && <th scope="col">Suspensión</th>}
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ player, e }, i) => (
                <tr key={player.id} style={{ '--i': Math.min(i, 20) } as CSSProperties}>
                  <th scope="row">
                    <span className="elg-who">
                      <span className="elg-num">{player.number ?? '–'}</span>
                      <span>{player.name}{e.late && <small>Alta después de la fecha límite</small>}</span>
                    </span>
                  </th>
                  {elig.rules.minGames.on && <td><b>{e.played}</b> <span className="elg-muted">/ {e.needed}</span></td>}
                  {elig.rules.suspension.on && (
                    <td>
                      {e.suspension ? (
                        <span className="elg-sus">
                          <b>{e.suspension.left} partido{e.suspension.left === 1 ? '' : 's'}</b>
                          <small>Expulsado · {matchName(e.suspension.matchId)}</small>
                        </span>
                      ) : <span className="elg-muted">—</span>}
                    </td>
                  )}
                  <td>
                    <span className="elg-state">
                      <span className={`elg-pill is-${e.status}`}>
                        {STATUS_LABEL[e.status]}{e.status === 'risk' && e.reasons[0] ? ` · ${e.reasons[0]}` : ''}
                      </span>
                      {canPardon && e.suspension && (
                        <Button size="sm" variant="ghost" disabled={busy === String(player.id)} onClick={() => pardon(player.name, player.id, e.suspension!.matchId)}>
                          Perdonar
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="elg-foot">“En riesgo” = todavía puede llegar al mínimo con los partidos que le faltan a su equipo.</p>
    </div>
  )
}

export default EligibilityPanel
