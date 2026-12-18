import type { ComponentType } from 'react'
import {
  HomeIcon, CalendarIcon, FootballIcon, TableIcon, TrophyIcon, StatsIcon, UsersIcon, BookIcon, CameraIcon, HistoryIcon,
  DashboardIcon, GearIcon, LayersIcon, ListIcon, EditIcon, MapPinIcon, WhistleIcon, TargetIcon, ClipboardCheckIcon
} from './NavIcons'

// Rediseño 2027: un solo lugar para los links del sitio y del admin, que
// usan el Header, el menú lateral de admin (AdminMenu) y el menú móvil
// (MobileNavDrawer). Las condiciones de rol son las mismas de siempre.

export type NavItem = { to: string; label: string; icon: ComponentType; end?: boolean }
export type NavGroup = { title: string; items: NavItem[] }

export const PUBLIC_NAV_ITEMS: NavItem[] = [
  { to: '', label: 'Inicio', end: true, icon: HomeIcon },
  { to: '/calendario', label: 'Calendario', icon: CalendarIcon },
  { to: '/results', label: 'Resultados', icon: FootballIcon },
  { to: '/tabla', label: 'Tabla', icon: TableIcon },
  { to: '/playoffs', label: 'Playoffs', icon: TrophyIcon },
  { to: '/estadisticas', label: 'Estadísticas', icon: StatsIcon },
  { to: '/equipos', label: 'Equipos', icon: UsersIcon },
  { to: '/historia', label: 'Historia', icon: HistoryIcon },
  { to: '/fotos', label: 'Fotos', icon: CameraIcon },
  { to: '/reglamento', label: 'Reglamento', icon: BookIcon }
]

// En un torneo relámpago (League.format === 'torneo') el bracket importa
// más que la tabla de grupos — se muestra "Playoffs" antes que "Tabla".
// Mejoras · A10: "Quiniela" solo aparece si la liga la activó.
export function getPublicNavItems(format?: string | null, opts: { quiniela?: boolean } = {}): NavItem[] {
  const base = opts.quiniela
    ? PUBLIC_NAV_ITEMS.flatMap(i => (i.to === '/estadisticas' ? [i, { to: '/quiniela', label: 'Quiniela', icon: TargetIcon }] : [i]))
    : PUBLIC_NAV_ITEMS
  if (format !== 'torneo') return base

  const items = [...base]
  const playoffsIndex = items.findIndex(i => i.to === '/playoffs')
  if (playoffsIndex === -1) return items

  const [playoffsItem] = items.splice(playoffsIndex, 1)
  const tablaIndex = items.findIndex(i => i.to === '/tabla')
  items.splice(tablaIndex === -1 ? items.length : tablaIndex, 0, playoffsItem)
  return items
}

type Roles = { isFullAdmin?: boolean; isReferee?: boolean; isCoach?: boolean }

export function getAdminNavGroups({ isFullAdmin, isReferee, isCoach }: Roles): NavGroup[] {
  const liga: NavItem[] = []
  const jornadas: NavItem[] = []
  const equipos: NavItem[] = []

  if (isFullAdmin) {
    liga.push(
      { to: '/admin', label: 'Panel', icon: DashboardIcon, end: true },
      { to: '/admin/gestor', label: 'Gestor de temporada', icon: LayersIcon },
      { to: '/admin/configuracion', label: 'Configuración', icon: GearIcon },
      { to: '/admin/analitica', label: 'Analítica', icon: StatsIcon },
      { to: '/admin/usuarios', label: 'Usuarios', icon: UsersIcon },
      { to: '/admin/sedes', label: 'Sedes', icon: MapPinIcon }
    )
    jornadas.push(
      { to: '/admin/jornadas', label: 'Jornadas', icon: ListIcon },
      { to: '/admin/crear', label: 'Crear jornada', icon: FootballIcon }
    )
  }
  if (isFullAdmin || isReferee) {
    jornadas.push(
      { to: '/admin/editar', label: 'Capturar resultados', icon: EditIcon },
      { to: '/admin/cancha', label: 'Modo cancha', icon: WhistleIcon }
    )
  }
  if (isFullAdmin) jornadas.push({ to: '/admin/torneo', label: 'Torneo', icon: TrophyIcon })

  if (isFullAdmin) equipos.push(
    { to: '/admin/equipos', label: 'Equipos y rosters', icon: UsersIcon },
    { to: '/admin/inscripciones', label: 'Inscripciones', icon: ClipboardCheckIcon }
  )
  if (isFullAdmin || isCoach) equipos.push({ to: '/admin/mi-equipo', label: 'Mi equipo', icon: UsersIcon })

  return [
    { title: 'Liga', items: liga },
    { title: 'Jornadas', items: jornadas },
    { title: 'Equipos', items: equipos }
  ].filter(group => group.items.length > 0)
}

const ROLE_LABELS: Record<string, string> = {
  SuperAdmin: 'Súper administrador',
  Admin: 'Administrador',
  Referi: 'Árbitro',
  Coach: 'Coach',
  Fotografo: 'Fotógrafo'
}

export function getRoleLabel(role?: string | null) {
  return (role && ROLE_LABELS[role]) || 'Miembro'
}
