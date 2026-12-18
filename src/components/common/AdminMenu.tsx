import { Link, NavLink } from 'react-router-dom'

import LeagueLogo from './LeagueLogo'
import SeasonSwitcher from '../filters/SeasonSwitcher'
import type { SeasonLike } from '../../utils/seasonNav'
import type { NavGroup } from './navConfig'
import './AdminMenu.css'

// Rediseño 2027 · Menú lateral de administración. Reemplaza el dropdown
// "Administración" del header: en escritorio vive fijo a la izquierda de
// todas las pantallas de /admin (ver AdminShell en LeagueLayout). En móvil
// estos mismos grupos salen en MobileNavDrawer.
type AdminMenuProps = {
  leagueSlug: string
  leagueName: string
  leagueLogo?: string | null
  /** Liga completa (para dibujar su logo con la identidad). */
  league?: { name?: string | null; image_url?: string | null; primary_color?: string | null; theme?: unknown } | null
  roleLabel: string
  groups: NavGroup[]
  /** Pendientes por grupo/ruta, p. ej. { '/admin/editar': 4 } */
  badges?: Record<string, number>
  /** Temporada en la que se está trabajando (siempre visible). */
  seasons?: SeasonLike[]
  season?: SeasonLike | null
  onChangeSeason?: (season: SeasonLike) => void
  manageSeasonsHref?: string | null
}

function AdminMenu({ leagueSlug, leagueName, leagueLogo, league, roleLabel, groups, badges = {}, seasons = [], season, onChangeSeason, manageSeasonsHref }: AdminMenuProps) {
  if (groups.every(group => group.items.length === 0)) return null

  return (
    <aside className="fs-admin-menu" aria-label="Administración">
      <Link to={`/${leagueSlug}`} className="fs-admin-brand">
        <LeagueLogo league={league ?? { name: leagueName, image_url: leagueLogo }} tone="color" className="fs-admin-brand-logo" />
        <span>
          <span className="fs-admin-brand-name">{leagueName}</span>
          <span className="fs-admin-brand-role">{roleLabel}</span>
        </span>
      </Link>

      {season && onChangeSeason && (
        <div className="fs-admin-season">
          <SeasonSwitcher variant="panel" seasons={seasons} season={season} onChange={onChangeSeason} manageHref={manageSeasonsHref} />
        </div>
      )}

      {groups.map(group => (
        <div className="fs-admin-group" key={group.title}>
          <span className="fs-admin-group-title">{group.title}</span>
          <nav aria-label={group.title}>
            {group.items.map(item => (
              <NavLink
                key={item.to}
                to={`/${leagueSlug}${item.to}`}
                end={item.end}
                className="fs-admin-link"
              >
                <item.icon />
                <span className="fs-admin-link-label">{item.label}</span>
                {badges[item.to] > 0 && <span className="fs-admin-badge">{badges[item.to]}</span>}
              </NavLink>
            ))}
          </nav>
        </div>
      ))}

      <div className="fs-admin-foot">
        <Link to={`/${leagueSlug}`} className="fs-btn fs-btn--ghost fs-btn--sm fs-btn--block">
          Ver sitio público
        </Link>
      </div>
    </aside>
  )
}

export default AdminMenu
