import { Outlet, useLocation } from "react-router-dom"
import { LeagueProvider, useLeague } from "../context/LeagueContext"
import { SeasonProvider } from "../context/SeasonContext"
import { CategoryProvider } from "../context/CategoryContext"
import { useLeagueMembership } from "../hooks/useLeagueMembership"
import Header from "../components/common/Header"
import Footer from "../components/common/Footer"
import AdminMenu from "../components/common/AdminMenu"
import { getAdminNavGroups, getRoleLabel } from "../components/common/navConfig"
import "./LeagueLayout.css"

/**
 * Rediseño 2027: el Header (con la cinta de marcadores) y el pie viven aquí
 * una sola vez, en lugar de montarse en cada página. Así no parpadean al
 * navegar y la cinta no vuelve a pedir datos.
 *
 * - Sitio público: Header + página + Footer.
 * - /admin/*: menú lateral + página (en móvil, el Header compacto con su
 *   menú de hamburguesa, que ya incluye los links de admin).
 *
 * Cada cambio de ruta hace un fade suave del contenido (`fs-route`).
 */

function PublicShell() {
  const { league } = useLeague()
  const { pathname } = useLocation()

  return (
    <div className="fs-shell">
      <Header league={league} />
      <div key={pathname} className="fs-route fs-shell-main">
        <Outlet />
      </div>
      <Footer league={league} />
    </div>
  )
}

function AdminShell() {
  const { league } = useLeague()
  const { pathname } = useLocation()
  const { role, isFullAdmin, isReferee, isCoach } = useLeagueMembership()
  const groups = getAdminNavGroups({ isFullAdmin, isReferee, isCoach })

  return (
    <div className="fs-shell fs-shell--admin">
      <div className="fs-admin-mobilebar">
        <Header league={league} compact />
      </div>
      <div className="fs-admin-layout">
        {league && groups.length > 0 && (
          <div className="fs-admin-side">
            <AdminMenu
              leagueSlug={league.slug}
              leagueName={league.name}
              leagueLogo={league.image_url}
              league={league}
              roleLabel={getRoleLabel(role)}
              groups={groups}
            />
          </div>
        )}
        <div key={pathname} className="fs-route fs-shell-main fs-admin-main">
          <Outlet />
        </div>
      </div>
    </div>
  )
}

function Shell() {
  const { pathname } = useLocation()
  // /:leagueSlug/admin y /:leagueSlug/admin/...
  const isAdmin = /^\/[^/]+\/admin(\/|$)/.test(pathname)
  return isAdmin ? <AdminShell /> : <PublicShell />
}

export default function LeagueLayout() {
  return (
    <LeagueProvider>
      <SeasonProvider>
        <CategoryProvider>
          <Shell />
        </CategoryProvider>
      </SeasonProvider>
    </LeagueProvider>
  )
}
