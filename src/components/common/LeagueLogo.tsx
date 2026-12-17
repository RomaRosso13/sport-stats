import { useState } from 'react'
import type { CSSProperties } from 'react'

import { leagueInitials, normalizeTheme, resolveColors } from '../../utils/leagueTheme'
import type { LeagueTheme } from '../../utils/leagueTheme'

import './LeagueLogo.css'

// Mejoras · B1.1 — Logo de la liga.
// - Con logo subido: se recorta en círculo o cuadrado, o se deja "original"
//   (forma escudo). Sobre la cabecera de color usa la versión en una tinta
//   si la liga la subió.
// - Sin logo: iniciales con el color principal y una franja del de apoyo.
type LogoLeague = { name?: string | null; image_url?: string | null; primary_color?: string | null; theme?: unknown } | null

type Props = {
  league: LogoLeague
  className?: string
  /** auto: en una tinta sobre la cabecera de color; color: siempre a color; mono: siempre en una tinta. */
  tone?: 'auto' | 'color' | 'mono'
  /** Identidad a usar en lugar de la guardada (vista previa de Configuración). */
  theme?: LeagueTheme
  /** Color de la versión en una tinta cuando no hay imagen (por omisión, el texto sobre el principal). */
  monoColor?: string
}

function LeagueLogo({ league, className = '', tone = 'auto', theme: themeOverride, monoColor }: Props) {
  const theme = themeOverride ?? normalizeTheme(league?.theme)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const c = resolveColors(league, theme)

  const mono = tone === 'mono' || (tone === 'auto' && theme.background === 'color')
  const shape = theme.logo_shape
  const name = league?.name || ''

  const monoUrl = theme.logo_mono_url
  const url = mono && monoUrl ? monoUrl : league?.image_url
  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt=""
        className={`league-logo is-img is-${shape} ${className}`.trim()}
        onError={() => setFailedUrl(url)}
      />
    )
  }

  const ink = monoColor || c.accentInk
  const style = (mono
    ? { '--ll-bg': 'transparent', '--ll-fg': ink, '--ll-band': ink, '--ll-ring': ink }
    : { '--ll-bg': c.accent, '--ll-fg': c.accentInk, '--ll-band': c.secondary, '--ll-ring': 'transparent' }) as CSSProperties

  return (
    <span className={`league-logo is-initials is-${shape} ${mono ? 'is-mono' : ''} ${className}`.trim()} style={style} aria-hidden="true">
      <span className="league-logo-text">{leagueInitials(name)}</span>
    </span>
  )
}

export default LeagueLogo
