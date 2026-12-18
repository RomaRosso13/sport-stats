import { Suspense, useEffect } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { LeagueProvider, useLeague } from "../context/LeagueContext"
import { SeasonProvider, useSeason } from "../context/SeasonContext"
import { CategoryProvider } from "../context/CategoryContext"
import { useLeagueMembership } from "../hooks/useLeagueMembership"
import Header from "../components/common/Header"
import Footer from "../components/common/Footer"
import AdminMenu from "../components/common/AdminMenu"
import { SeasonNotice } from "../components/filters/SeasonSwitcher"
import { getAdminNavGroups, getRoleLabel } from "../components/common/navConfig"
import { setTrackingContext, trackPath } from "../libs/tracker"
import { roleForTracking } from "../utils/analytics"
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

// Mejoras · E4: mientras se descarga una pantalla (solo la primera vez).
// Aparece con un pequeño retraso para no parpadear si carga rápido.
function RouteLoading() {
  return (
    <div className="fs-route-loading" role="status">
      <span className="fs-route-spinner" aria-hidden="true" />
      <span className="fs-sr-only">Cargando…</span>
    </div>
  )
}

function PublicShell() {
  const { league } = useLeague()
  const { seasons, season, setSeason } = useSeason()
  const { pathname } = useLocation()

  return (
    <div className="fs-shell">
      <Header league={league} />
      <SeasonNotice seasons={seasons} season={season} onChange={setSeason} />
      <div key={pathname} className="fs-route fs-shell-main">
        <Suspense fallback={<RouteLoading />}><Outlet /></Suspense>
      </div>
      <Footer league={league} />
    </div>
  )
}

function AdminShell() {
  const { league } = useLeague()
  const { pathname } = useLocation()
  const { role, isFullAdmin, isReferee, isCoach } = useLeagueMembership()
  const { seasons, season, setSeason } = useSeason()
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
              seasons={seasons}
              season={season}
              onChangeSeason={setSeason}
              manageSeasonsHref={isFullAdmin ? `/${league.slug}/admin/gestor` : null}
            />
          </div>
        )}
        <div key={pathname} className="fs-route fs-shell-main fs-admin-main">
          <SeasonNotice className="fs-admin-notice" seasons={seasons} season={season} onChange={setSeason} />
          <Suspense fallback={<RouteLoading />}><Outlet /></Suspense>
        </div>
      </div>
    </div>
  )
}

// Mejoras · E3: cuenta una visita por cada cambio de ruta dentro de la liga,
// ya sabiendo el rol (así el equipo de la liga no infla los números).
function AnalyticsTracker() {
  const { league } = useLeague()
  const { pathname } = useLocation()
  const { role, loading } = useLeagueMembership()
  const leagueId = league?.id ?? null
  const slug = league?.slug ?? ''

  useEffect(() => {
    if (!leagueId || loading) return
    setTrackingContext(leagueId, roleForTracking(role))
    const prefix = `/${slug}`
    const decoded = decodeURIComponent(pathname)
    trackPath(decoded.startsWith(prefix) ? decoded.slice(prefix.length) || '/' : '/')
  }, [leagueId, slug, pathname, role, loading])

  return null
}

function Shell() {
  const { pathname } = useLocation()
  // /:leagueSlug/admin y /:leagueSlug/admin/...
  const isAdmin = /^\/[^/]+\/admin(\/|$)/.test(pathname)
  return (
    <>
      <AnalyticsTracker />
      {isAdmin ? <AdminShell /> : <PublicShell />}
    </>
  )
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
