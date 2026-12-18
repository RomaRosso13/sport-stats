import { Link, NavLink } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'

import { useSeason } from '../../context/SeasonContext'
import { useAuth } from "../../context/AuthContext"
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import { signOut } from '../../services/auth.service'
import { getUserByAuthId } from '../../services/league_user.service'
import { clearDefaultLeagueSlug } from '../../utils/defaultLeague'

import SeasonSwitcher from '../filters/SeasonSwitcher'
import LoginForm from '../auth/LoginForm'
import InstallAppButton from './InstallAppButton'
import MobileNavDrawer from './MobileNavDrawer'
import ThemeToggle from './ThemeToggle'
import ScoreTicker from './ScoreTicker'
import LeagueLogo from './LeagueLogo'
import GlobalSearch from './GlobalSearch'
import { getAdminNavGroups, getPublicNavItems } from './navConfig'

import './Header.css'

// Rediseño 2027 · Cabecera: cinta de marcadores + barra con la liga y las
// acciones + navegación con subrayado animado (que se queda fija al bajar).
// Vive en LeagueLayout, así que ya no se vuelve a montar en cada página.
// `compact`: sin cinta ni navegación pública (barra móvil del admin).
type HeaderLeague = { name: string; slug: string; image_url?: string | null; format?: string | null; primary_color?: string | null; theme?: unknown; quiniela_enabled?: boolean | null }

function Header({ league, compact = false }: { league: HeaderLeague | null; compact?: boolean }) {
  const { user } = useAuth()
  const { seasons, season, setSeason } = useSeason()
  const { isMember, isFullAdmin, isReferee, isCoach } = useLeagueMembership()
  const navItems = getPublicNavItems(league?.format, { quiniela: !!league?.quiniela_enabled })

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [showLoginForm, setShowLoginForm] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const authRef = useRef(null)

  useEffect(() => {
    let isMounted = true

    async function loadDisplayName() {
      if (!user?.id) {
        if (isMounted) setDisplayName('')
        return
      }

      try {
        const profile = await getUserByAuthId(user.id)
        if (isMounted) setDisplayName(profile?.name || '')
      } catch (err) {
        console.error(err)
      }
    }

    loadDisplayName()

    return () => {
      isMounted = false
    }
  }, [user?.id])

  useEffect(() => {
    if (!showLoginForm) return

    function handleClickOutside(e) {
      if (authRef.current && !authRef.current.contains(e.target)) {
        setShowLoginForm(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showLoginForm])

  if (!league) return null

  function handleChangeLeague() {
    clearDefaultLeagueSlug()
    window.location.href = '/'
  }

  async function handleLogout() {
    try {
      await signOut()
      setShowLoginForm(false)
      setDrawerOpen(false)
      window.location.href = `/${league.slug}`
    } catch (err) {
      console.error(err.message)
    }
  }

  const adminNavGroups = getAdminNavGroups({ isFullAdmin, isReferee, isCoach })
  const firstAdminItem = adminNavGroups[0]?.items[0]

  return (
    <header className="fs-header">
      {!compact && <ScoreTicker leagueSlug={league.slug} />}

      <div className="fs-header-bar">
        <Link to={`/${league.slug}`} className="fs-brand">
          <LeagueLogo league={league} className="fs-brand-logo" />
          <span className="fs-brand-name">{league.name}</span>
        </Link>

        {season && seasons.length > 0 && (
          <SeasonSwitcher
            className="fs-header-season"
            seasons={seasons}
            season={season}
            onChange={setSeason}
            manageHref={isFullAdmin ? `/${league.slug}/admin/gestor` : null}
          />
        )}

        <div className="fs-header-actions">
          <GlobalSearch leagueSlug={league.slug} publicItems={navItems} adminGroups={isMember ? adminNavGroups : []} />

          <ThemeToggle className="fs-icon-btn" />

          <InstallAppButton className="fs-btn fs-btn--ghost fs-btn--sm" />

          {isMember && firstAdminItem && (
            <Link to={`/${league.slug}${firstAdminItem.to}`} className="fs-btn fs-btn--sm">
              Administración
            </Link>
          )}

          {!user ? (
            <div className="fs-auth" ref={authRef}>
              <button
                type="button"
                className="fs-btn fs-btn--ghost fs-btn--sm"
                onClick={() => setShowLoginForm(prev => !prev)}
                aria-expanded={showLoginForm}
              >
                Inicia sesión
              </button>

              {showLoginForm && (
                <LoginForm onClose={() => setShowLoginForm(false)} />
              )}
            </div>
          ) : (
            <div className="fs-user">
              <span className="fs-user-name" title={user.email}>{displayName || user.email}</span>
              <button type="button" className="fs-btn fs-btn--ghost fs-btn--sm" onClick={handleLogout}>
                Salir
              </button>
            </div>
          )}

          <button type="button" className="fs-link-btn fs-hide-mobile" onClick={handleChangeLeague}>
            Cambiar de liga
          </button>

          <button
            type="button"
            className="fs-menu-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={drawerOpen}
          >
            <span aria-hidden="true" />
          </button>
        </div>
      </div>

      {!compact && <nav className="fs-nav" aria-label="Secciones de la liga">
        <div className="fs-nav-inner">
          {navItems.map(item => (
            <NavLink
              key={item.to || 'home'}
              to={`/${league.slug}${item.to}`}
              end={item.end}
              className="fs-nav-link"
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>}

      <MobileNavDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        leagueSlug={league.slug}
        publicItems={navItems}
        adminGroups={adminNavGroups}
        isMember={isMember}
        onChangeLeague={handleChangeLeague}
        seasons={seasons}
        season={season}
        onChangeSeason={setSeason}
        user={user}
        displayName={displayName}
        onLogout={handleLogout}
      />
    </header>
  )
}

export default Header
