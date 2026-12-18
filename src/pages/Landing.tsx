import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import logo from '../assets/flagstatslogo.jpeg'
import InstallAppButton from '../components/common/InstallAppButton'

import { getActiveLeagues } from '../services/league.service'
import { applyLeagueBranding } from '../utils/applyLeagueBranding'
import { getDefaultLeagueSlug, setDefaultLeagueSlug } from '../utils/defaultLeague'
import { isValidHex } from '../utils/colorMath'

import './Landing.css'

function Landing() {
  const navigate = useNavigate()
  const [leagues, setLeagues] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    applyLeagueBranding(null, null)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function init() {
      try {
        const data = await getActiveLeagues()
        if (cancelled) return

        const savedSlug = getDefaultLeagueSlug()
        const savedLeague = savedSlug && (data || []).find(l => l.slug === savedSlug)

        // Ya eligió su liga antes en este dispositivo: entra directo, sin
        // pasar por el selector.
        if (savedLeague) {
          navigate(`/${savedLeague.slug}`, { replace: true })
          return
        }

        setLeagues(data || [])
      } catch (err) {
        console.error(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    init()
    return () => { cancelled = true }
  }, [navigate])

  const filteredLeagues = leagues.filter(league =>
    league.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  function handleSelectLeague(slug) {
    setDefaultLeagueSlug(slug)
    navigate(`/${slug}`)
  }

  // Rediseño 2027 · Portada sin tarjetas: titular gigante y la lista de
  // ligas como renglones tipográficos con el color de cada liga.
  return (
    <div className="app-home">
      <header className="app-home-top">
        <img src={logo} alt="FlagStats" className="app-home-logo" />
        <InstallAppButton className="app-home-install-btn" />
      </header>

      <main className="app-home-main">
        <span className="fs-eyebrow">FlagStats · Tochito y flag football</span>
        <h1 className="app-home-title">
          <span className="fs-mask"><span>Elige</span></span>{' '}
          <span className="fs-mask"><span style={{ '--delay': '120ms' } as CSSProperties}>tu liga.</span></span>
        </h1>
        <p className="app-home-subtitle">La próxima vez entrarás directo, sin pasar por aquí.</p>

        {loading && <p className="app-home-status">Cargando ligas…</p>}

        {!loading && leagues.length === 0 && (
          <p className="app-home-status">Todavía no hay ligas activas.</p>
        )}

        {!loading && leagues.length > 0 && (
          <label className="app-home-search-wrap">
            <span className="fs-sr-only">Buscar liga</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              className="app-home-search"
              placeholder="Buscar liga…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </label>
        )}

        {!loading && leagues.length > 0 && (
          <div className="app-home-league-list">
            {filteredLeagues.length === 0 && (
              <p className="app-home-status">No encontramos ligas con ese nombre.</p>
            )}
            {filteredLeagues.map((league, index) => (
              <button
                type="button"
                key={league.id}
                className="app-home-league-item fs-rise"
                style={{
                  '--i': Math.min(index, 12),
                  '--league-c': isValidHex(league.primary_color) ? league.primary_color : 'var(--ink)',
                } as CSSProperties}
                onClick={() => handleSelectLeague(league.slug)}
              >
                {league.image_url ? (
                  <img src={league.image_url} alt="" className="app-home-league-logo" loading="lazy" />
                ) : (
                  <span className="app-home-league-logo app-home-league-logo-fallback" aria-hidden="true">🏈</span>
                )}
                <span className="app-home-league-name">{league.name}</span>
                <svg className="app-home-league-arrow" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            ))}
          </div>
        )}

        <Link to="/nosotros" className="app-home-about-link fs-underline">¿Qué es FlagStats?</Link>
      </main>
    </div>
  )
}

export default Landing
