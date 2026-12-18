import { useEffect, useState } from 'react'

import { SectionHeader } from '../ui'
import { getSanctionsByPlayer } from '../../services/discipline.service.js'
import { disciplineTotals } from '../../utils/discipline'
import type { Sanction } from '../../utils/discipline'

// Mejoras · B6 — Disciplina del jugador en la temporada. Sin sanciones no se muestra.
function PlayerDiscipline({ playerId, className }: { playerId: number | string; className?: string }) {
  const [rows, setRows] = useState<{ key: string; list: Pick<Sanction, 'match_id' | 'kind'>[] } | null>(null)
  const key = String(playerId)

  useEffect(() => {
    let alive = true
    getSanctionsByPlayer(key)
      .then(list => { if (alive) setRows({ key, list: list || [] }) })
      .catch(() => { if (alive) setRows({ key, list: [] }) })
    return () => { alive = false }
  }, [key])

  const list = rows?.key === key ? rows.list : []
  if (!list.length) return null
  const { warnings, expulsions } = disciplineTotals(list)

  return (
    <section className={className}>
      <SectionHeader title="Disciplina" />
      <div className="pd-discipline">
        <span><span className="pd-card is-warn" aria-hidden="true" /><b className="fs-num">{warnings}</b> amonestaci{warnings === 1 ? 'ón' : 'ones'}</span>
        <span><span className="pd-card is-out" aria-hidden="true" /><b className="fs-num">{expulsions}</b> expulsi{expulsions === 1 ? 'ón' : 'ones'}</span>
      </div>
    </section>
  )
}

export default PlayerDiscipline
