import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { NavLink } from 'react-router-dom'

import ThemeToggle from './ThemeToggle'
import InstallAppButton from './InstallAppButton'
import SeasonSwitcher from '../filters/SeasonSwitcher'
import LoginForm from '../auth/LoginForm'

import './MobileNavDrawer.css'

// Temporada, tema, instalar app y cuenta viven aquí (y no en el header) para
// que la barra superior en móvil quede en una sola fila: logo + nombre +
// hamburguesa. Ver Header.css para las reglas que ocultan esos controles
// del header en pantallas angostas.
// Rediseño 2027: entra deslizándose desde la derecha, con links grandes en
// tipografía display y el admin agrupado igual que el menú lateral.
function MobileNavDrawer({
  open, onClose, leagueSlug, publicItems, adminGroups = [], isMember, onChangeLeague,
  seasons, season, onChangeSeason, user, displayName, onLogout
}) {
  const [showLoginForm, setShowLoginForm] = useState(false)
  const closeRef = useRef(null)

  useEffect(() => {
    if (open) closeRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open) setShowLoginForm(false)
  }, [open])

  if (!open) return null

  return (
    <>
      <div className="nav-drawer-scrim" onClick={onClose} />

      <div className="nav-drawer" role="dialog" aria-modal="true" aria-label="Menú">
        <button ref={closeRef} type="button" className="nav-drawer-close" onClick={onClose} aria-label="Cerrar menú">
          ×
        </button>

        <div className="nav-drawer-toolbar">
          <ThemeToggle />
          <InstallAppButton className="menu-link-btn nav-drawer-install-btn" />
        </div>

        {season && seasons?.length > 0 && (
          <div className="nav-drawer-season">
            <span className="menu-section-title">Temporada</span>
            <SeasonSwitcher variant="panel" seasons={seasons} season={season} onChange={onChangeSeason} />
          </div>
        )}

        <span className="menu-section-title">Cuenta</span>
        <div className="nav-drawer-account">
          {!user ? (
            showLoginForm ? (
              <LoginForm onClose={() => setShowLoginForm(false)} />
            ) : (
              <button type="button" className="menu-link-btn" onClick={() => setShowLoginForm(true)}>
                Iniciar sesión
              </button>
            )
          ) : (
            <>
              <span className="nav-drawer-user-name">Bienvenid@ {displayName || user.email}</span>
              <button type="button" className="menu-link-btn" onClick={onLogout}>
                Cerrar sesión
              </button>
            </>
          )}
        </div>

        <button type="button" className="menu-link-btn" onClick={onChangeLeague}>
          Cambiar de liga
        </button>

        <span className="menu-section-title">Navegación</span>
        <nav className="nav-drawer-public" aria-label="Secciones de la liga">
          {publicItems.map((item, i) => (
            <NavLink
              key={item.to || 'home'}
              to={`/${leagueSlug}${item.to}`}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) => `nav-drawer-big ${isActive ? 'active' : ''}`}
              style={{ '--i': i } as CSSProperties}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {isMember && adminGroups.map(group => (
          <div key={group.title} className="nav-drawer-group">
            <span className="menu-section-title">{group.title}</span>
            {group.items.map(item => (
              <NavLink
                key={item.to}
                to={`/${leagueSlug}${item.to}`}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) => isActive ? 'active' : ''}
              >
                <item.icon />
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

export default MobileNavDrawer
