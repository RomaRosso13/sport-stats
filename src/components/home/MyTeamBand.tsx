import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { ScoreLine } from '../match/ScoreLine'
import AddToCalendar from '../common/AddToCalendar'
import { useFavoriteTeam } from '../../hooks/useFavoriteTeam'
import { getContrastText, isValidHex } from '../../utils/colorMath'

import './MyTeamBand.css'

// Mejoras · A1 — Franja "Mi equipo" arriba del Inicio: lugar en la tabla,
// récord, racha, próximo partido y último resultado del equipo que sigue
// el aficionado. Sin equipo, una invitación discreta (se puede cerrar).

const HINT_KEY = 'flagstats-fav-hint-dismissed'

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const sameId = (a, b) => a != null && b != null && String(a) === String(b)

function MyTeamBand({ leagueSlug, leagueName, category, categories, setCategory, matches, table }) {
  const { favorite, unfollow } = useFavoriteTeam()
  const [hintDismissed, setHintDismissed] = useState(() => {
    try { return localStorage.getItem(HINT_KEY) === '1' } catch { return false }
  })

  if (!favorite) {
    if (hintDismissed) return null
    return (
      <aside className="mt-hint fs-rise">
        <span className="mt-hint-star" aria-hidden="true">★</span>
        <span>Sigue a tu equipo y aquí verás su próximo partido, su lugar y su último resultado.</span>
        <Link to={`/${leagueSlug}/equipos`} className="fs-underline mt-hint-link">Elegir equipo</Link>
        <button
          type="button"
          className="mt-hint-close"
          aria-label="Ocultar sugerencia"
          onClick={() => {
            try { localStorage.setItem(HINT_KEY, '1') } catch { /* sin almacenamiento */ }
            setHintDismissed(true)
          }}
        >×</button>
      </aside>
    )
  }

  const bg = isValidHex(favorite.primary_color) ? favorite.primary_color : '#0E0E10'
  const style = { '--mt-bg': bg, '--mt-fg': getContrastText(bg) } as CSSProperties

  // El equipo es de otra categoría: solo un atajo para cambiar a ella.
  if (!sameId(favorite.category_id, category?.id)) {
    const favCategory = (categories || []).find(c => sameId(c.id, favorite.category_id))
    return (
      <aside className="mt-strip fs-rise" style={style}>
        <span className="mt-strip-label">★ Mi equipo</span>
        <Link to={`/${leagueSlug}/equipos/${favorite.id}`} className="mt-strip-name">{favorite.name}</Link>
        {favCategory ? (
          <button type="button" className="mt-strip-btn" onClick={() => setCategory(favCategory)}>
            Ver {favCategory.name || favCategory.type}
          </button>
        ) : (
          <>
            <span className="mt-strip-note">No juega esta temporada</span>
            <button type="button" className="mt-strip-btn" onClick={unfollow}>Dejar de seguir</button>
          </>
        )}
      </aside>
    )
  }

  const mine = (matches || []).filter(m => sameId(m.local_team?.id, favorite.id) || sameId(m.visit_team?.id, favorite.id))
  const byDate = (a, b) => `${a.date} ${a.hour || ''}`.localeCompare(`${b.date} ${b.hour || ''}`)
  const played = mine.filter(m => m.status === 'Terminado').sort(byDate)
  const pending = mine.filter(m => m.status !== 'Terminado' && m.status !== 'Por aprobar').sort(byDate)
  const today = todayKey()
  const next = pending.find(m => (m.date || '') >= today) || pending[0] || null
  const last = played[played.length - 1] || null
  const streak = played.slice(-5).map(m => {
    const isLocal = sameId(m.local_team?.id, favorite.id)
    const own = isLocal ? m.local_points : m.visit_points
    const other = isLocal ? m.visit_points : m.local_points
    return { id: m.id, r: own > other ? 'G' : own < other ? 'P' : 'E' }
  })

  const rowIndex = (table || []).findIndex(r => sameId(r.id, favorite.id))
  const row = rowIndex >= 0 ? table[rowIndex] : null
  const record = row ? (row.e > 0 ? `${row.g}–${row.e}–${row.p}` : `${row.g}–${row.p}`) : null

  return (
    <section className="mt-band fs-rise" style={style} aria-label={`Mi equipo: ${favorite.name}`}>
      <div className="mt-id">
        <span className="mt-eyebrow">★ Mi equipo</span>
        <Link to={`/${leagueSlug}/equipos/${favorite.id}`} className="mt-name">
          <span className="fs-mask"><span>{favorite.name}</span></span>
        </Link>
        <dl className="mt-nums">
          {row && (
            <div>
              <dt>Lugar</dt>
              <dd>{rowIndex + 1}°<small> de {table.length}</small></dd>
            </div>
          )}
          {record && (
            <div>
              <dt>Récord</dt>
              <dd>{record}</dd>
            </div>
          )}
          {streak.length > 0 && (
            <div>
              <dt>Racha</dt>
              <dd className="mt-streak" aria-label={`Últimos resultados: ${streak.map(s => s.r).join(', ')}`}>
                {streak.map((s, i) => <span key={s.id} className={`mt-dot is-${s.r}`} style={{ '--i': i } as CSSProperties}>{s.r}</span>)}
              </dd>
            </div>
          )}
        </dl>
        <AddToCalendar
          mode="team"
          className="mt-calendar"
          team={{ id: favorite.id, name: favorite.name }}
          matches={mine}
          leagueName={leagueName}
          leagueSlug={leagueSlug}
        />
      </div>

      <div className="mt-games">
        <div className="mt-game">
          <span className="mt-game-label">Próximo partido</span>
          {next ? <ScoreLine match={next} size="sm" showLogos={false} /> : <p className="mt-empty">Sin partidos programados</p>}
        </div>
        <div className="mt-game">
          <span className="mt-game-label">Último resultado</span>
          {last ? <ScoreLine match={last} size="sm" showLogos={false} resultFor={favorite.id} index={1} /> : <p className="mt-empty">Aún no juega</p>}
        </div>
      </div>
    </section>
  )
}

export default MyTeamBand
