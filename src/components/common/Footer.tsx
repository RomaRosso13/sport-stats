import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { getActiveSponsors } from '../../services/sponsor.service.js'

import './Footer.css'

// Rediseño 2027 · Pie editorial. Con `league` muestra el nombre de la liga
// en grande y los accesos a sus secciones; sin liga (p. ej. Contacto) queda
// solo la franja de abajo.
type Sponsor = { id: number; name: string; logo_url: string | null; link_url: string | null; on_site: boolean }

function Footer({ league = null }: { league?: { id?: number; name: string; slug: string } | null }) {
  const year = new Date().getFullYear()
  const leagueId = league?.id
  const [sponsors, setSponsors] = useState<{ leagueId: number; list: Sponsor[] } | null>(null)

  // Mejoras · D3 — patrocinadores de la liga (los marcados "en el sitio").
  useEffect(() => {
    if (!leagueId) return
    let alive = true
    getActiveSponsors(leagueId).then(rows => { if (alive) setSponsors({ leagueId, list: (rows as Sponsor[]).filter(s => s.on_site) }) })
    return () => { alive = false }
  }, [leagueId])
  const shown = sponsors && sponsors.leagueId === leagueId ? sponsors.list : []

  return (
    <footer className="fs-footer">
      {league && (
        <div className="fs-footer-top">
          <Link to={`/${league.slug}`} className="fs-footer-league">{league.name}</Link>
          <nav className="fs-footer-links" aria-label="Accesos rápidos">
            <Link className="fs-underline" to={`/${league.slug}/calendario`}>Calendario</Link>
            <Link className="fs-underline" to={`/${league.slug}/tabla`}>Tabla</Link>
            <Link className="fs-underline" to={`/${league.slug}/estadisticas`}>Estadísticas</Link>
            <Link className="fs-underline" to={`/${league.slug}/reglamento`}>Reglamento</Link>
          </nav>
        </div>
      )}

      {shown.length > 0 && (
        <section className="fs-footer-sponsors" aria-label="Patrocinadores">
          <span className="fs-footer-sponsors-label">Patrocinadores</span>
          <ul>
            {shown.map(s => {
              const body = s.logo_url ? <img src={s.logo_url} alt={s.name} loading="lazy" /> : <span>{s.name}</span>
              return (
                <li key={s.id}>
                  {s.link_url ? <a href={s.link_url} target="_blank" rel="noopener noreferrer sponsored" title={s.name}>{body}</a> : body}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="fs-footer-bottom">
        <div className="fs-footer-bottom-inner">
        <span>© {year} {league?.name ?? 'Liga'} · Todos los derechos reservados</span>
        <nav className="fs-footer-legal" aria-label="Legal">
          <Link className="fs-underline" to="/privacidad">Aviso de Privacidad</Link>
          <Link className="fs-underline" to="/contacto">Contacto</Link>
          <a className="fs-footer-made" href="/">
            <span className="fs-footer-mark" aria-hidden="true" />
            Hecho con FlagStats
          </a>
        </nav>
        </div>
      </div>
    </footer>
  )
}

export default Footer
