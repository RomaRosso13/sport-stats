import { Link } from 'react-router-dom'

import './Footer.css'

// Rediseño 2027 · Pie editorial. Con `league` muestra el nombre de la liga
// en grande y los accesos a sus secciones; sin liga (p. ej. Contacto) queda
// solo la franja de abajo.
function Footer({ league = null }: { league?: { name: string; slug: string } | null }) {
  const year = new Date().getFullYear()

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
