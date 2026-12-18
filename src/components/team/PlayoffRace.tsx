import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import { SectionHeader } from '../ui'
import { getCategoryById } from '../../services/category.service.js'
import { getTeamsByCategoryId } from '../../services/team.service'
import { getMatchDaysByCategoryId } from '../../services/matchday.service'
import { getMatchesByMatchDayIds } from '../../services/match.service'
import { countsForStandings } from '../../utils/matchStages'
import { playoffRace, raceMessage } from '../../utils/playoffRace'
import type { RaceRow } from '../../utils/playoffRace'
import { isValidHex } from '../../utils/colorMath'

import './PlayoffRace.css'

// Mejoras · C2 — ¿Qué necesita mi equipo? (Tabla y perfil del equipo).

const STATUS_LABEL = { clasificado: 'Clasificado', eliminado: 'Eliminado', 'en-carrera': 'En carrera' }
const pct = (x: number) => `${Math.round(x * 100)} %`

type Row = { id: number | string; equipo?: string; name?: string; color?: string | null; primary_color?: string | null }

/** Sección "Carrera a playoffs" debajo de la tabla. */
export function PlayoffRaceTable({ rows, race, spots, perDivision, leagueSlug }: {
  rows: Row[]
  race: Record<string, RaceRow>
  spots: number
  perDivision: boolean
  leagueSlug: string
}) {
  const list = rows.filter(r => race[String(r.id)])
  if (!list.length) return null
  const exact = list.every(r => race[String(r.id)].exact)
  return (
    <section className="prc">
      <SectionHeader
        title="Carrera a playoffs"
        eyebrow={`Clasifican ${spots}${perDivision ? ' por división' : ''}`}
      />
      <ul className="prc-list">
        {list.map(r => {
          const x = race[String(r.id)]
          const color = r.color || r.primary_color
          return (
            <li key={r.id} className={`prc-row is-${x.status}`} style={{ '--prc-color': isValidHex(color ?? undefined) ? color : 'var(--muted)', '--w': x.probability } as CSSProperties}>
              <Link to={`/${leagueSlug}/equipos/${r.id}`} className="prc-name">{r.equipo || r.name}</Link>
              <span className={`prc-chip is-${x.status}`}>{STATUS_LABEL[x.status]}</span>
              <span className="prc-bar" aria-hidden="true"><span /></span>
              <span className="prc-pct fs-num">{pct(x.probability)}</span>
              <span className="prc-msg">{raceMessage(x)}</span>
            </li>
          )
        })}
      </ul>
      <p className="prc-note">
        Con los partidos de temporada regular ya programados, contando cada partido como 50/50
        {exact ? '' : ' (probabilidad estimada con miles de simulaciones)'}.
        Si al final hay empate en puntos, se toma el peor caso para decir que alguien ya está seguro o eliminado.
      </p>
    </section>
  )
}

/** Tarjeta "¿Qué necesita?" en el perfil del equipo. Se carga sola. */
export function TeamPlayoffOutlook({ teamId, categoryId, className }: {
  teamId: number | string
  categoryId: number | string
  className?: string
}) {
  const [state, setState] = useState<{ key: string; row: RaceRow | null; spots: number } | null>(null)
  const key = `${teamId}:${categoryId}`

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const category = await getCategoryById(categoryId)
        const spots = Number(category?.playoff_spots) || 0
        if (!spots) { if (alive) setState({ key, row: null, spots: 0 }); return }
        const [teams, mds] = await Promise.all([getTeamsByCategoryId(categoryId), getMatchDaysByCategoryId(categoryId)])
        const matches = mds.length ? await getMatchesByMatchDayIds(mds.map(md => md.id)) : []
        const race = playoffRace(matches.filter(m => countsForStandings(m.type)), teams, spots)
        if (alive) setState({ key, row: race[String(teamId)] || null, spots })
      } catch (err) {
        console.error(err)
        if (alive) setState({ key, row: null, spots: 0 })
      }
    }
    load()
    return () => { alive = false }
  }, [key, teamId, categoryId])

  const row = state?.key === key ? state.row : null
  if (!row) return null
  return (
    <section className={className}>
      <SectionHeader title="¿Qué necesita?" eyebrow={`Clasifican ${state?.spots}`} />
      <div className={`prc-card is-${row.status}`} style={{ '--w': row.probability } as CSSProperties}>
        <span className={`prc-chip is-${row.status}`}>{STATUS_LABEL[row.status]}</span>
        <p className="prc-card-msg">{raceMessage(row)}</p>
        {row.status === 'en-carrera' && (
          <>
            <span className="prc-bar" aria-hidden="true"><span /></span>
            <span className="prc-card-pct"><b className="fs-num">{pct(row.probability)}</b> de probabilidad de clasificar</span>
          </>
        )}
        <span className="prc-card-facts">{row.points} pts · {row.remaining} partido{row.remaining === 1 ? '' : 's'} por jugar · máximo posible {row.maxPoints} pts</span>
      </div>
    </section>
  )
}
