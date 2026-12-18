import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'

import { useOptionalLeague } from '../../context/LeagueContext'
import { useCategory } from '../../context/CategoryContext'
import { useFavoriteTeam } from '../../hooks/useFavoriteTeam'
import type { FavoriteTeam } from '../../hooks/useFavoriteTeam'
import { useSearchIndex } from '../../hooks/useSearchIndex'
import type { SearchIndex, SearchMatch } from '../../hooks/useSearchIndex'
import { highlightParts, scoreText, splitVersus, tokenize } from '../../utils/searchIndex'
import { parseLocalDate } from '../../utils/parseLocalDate'
import { getInitials } from '../../utils/initials'
import TeamLogo from './TeamLogo'
import type { NavGroup, NavItem } from './navConfig'
import { StatsIcon } from './NavIcons'

import './GlobalSearch.css'

/**
 * Mejoras · A6 — Búsqueda global.
 * Botón en la cabecera + ventana tipo "⌘K": equipos, jugadores, partidos y
 * secciones de toda la temporada (todas las categorías). Se abre con
 * ⌘K / Ctrl+K o "/", se maneja con flechas y Enter. Sin texto muestra lo
 * último que abriste, tu equipo y las secciones.
 */

type Kind = 'team' | 'player' | 'match' | 'page'

type Result = {
  key: string
  kind: Kind
  title: string
  subtitle?: string
  to: string
  categoryId?: string | number | null
  logoUrl?: string | null
  color?: string | null
  icon?: NavItem['icon']
  match?: SearchMatch
}

type Group = { label: string; items: Result[] }

type Recent = Omit<Result, 'icon' | 'match'>

// Mejoras · A7: el comparador no está en el menú, pero se encuentra aquí.
const COMPARE_PAGE: NavItem = { to: '/comparar', label: 'Comparar equipos y jugadores', icon: StatsIcon }

const RECENT_PREFIX = 'flagstats-search-recent:'
const MAX_RECENT = 6

function readRecent(leagueId: string | number | undefined): Recent[] {
  if (leagueId == null) return []
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_PREFIX + leagueId) || '[]')
    return Array.isArray(parsed) ? parsed.filter(r => r && r.key && r.to) : []
  } catch {
    return []
  }
}

function saveRecent(leagueId: string | number | undefined, item: Result) {
  if (leagueId == null) return
  const entry: Recent = {
    key: item.key, kind: item.kind, title: item.title, subtitle: item.subtitle,
    to: item.to, categoryId: item.categoryId, logoUrl: item.logoUrl, color: item.color
  }
  const next = [entry, ...readRecent(leagueId).filter(r => r.key !== item.key)].slice(0, MAX_RECENT)
  try { localStorage.setItem(RECENT_PREFIX + leagueId, JSON.stringify(next)) } catch { /* sin espacio */ }
}

function isMac() {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
}

function formatDay(date: string | null) {
  const d = parseLocalDate(date)
  if (!d) return 'Fecha por definir'
  return d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
}

const isFinished = (m: SearchMatch) => m.status === 'Terminado' && m.local_points != null && m.visit_points != null
const matchWhen = (m: SearchMatch) => `${m.date || '9999'} ${m.hour || ''}`

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function matchResult(m: SearchMatch, slug: string): Result {
  const finished = isFinished(m)
  const when = finished
    ? `Final · ${formatDay(m.date)}`
    : `${formatDay(m.date)}${m.hour ? ` · ${m.hour.slice(0, 5)}` : ''}`
  return {
    key: `match:${m.id}`,
    kind: 'match',
    title: `${m.local_team.name} vs ${m.visit_team.name}`,
    subtitle: [when, m.matchdayName, m.categoryName].filter(Boolean).join(' · '),
    to: `/${slug}/partido/${m.id}`,
    categoryId: m.category_id,
    match: m
  }
}

/** Partidos de esos equipos: el próximo y el último de cada uno. */
function matchesForTeams(index: SearchIndex, teamIds: string[], slug: string, limit = 4): Result[] {
  const today = todayKey()
  const picked = new Map<string, SearchMatch>()
  for (const id of teamIds) {
    const mine = index.matches
      .filter(m => String(m.local_team.id) === id || String(m.visit_team.id) === id)
      .sort((a, b) => matchWhen(a).localeCompare(matchWhen(b)))
    const next = mine.find(m => !isFinished(m) && (m.date || '9999') >= today)
    const last = [...mine].reverse().find(isFinished)
    for (const m of [next, last]) if (m) picked.set(String(m.id), m)
  }
  return [...picked.values()]
    .sort((a, b) => Number(isFinished(a)) - Number(isFinished(b)) || matchWhen(a).localeCompare(matchWhen(b)))
    .slice(0, limit)
    .map(m => matchResult(m, slug))
}

function buildGroups({ query, index, slug, pages, recent, fav }: {
  query: string
  index: SearchIndex | null
  slug: string
  pages: NavItem[]
  recent: Recent[]
  fav: FavoriteTeam | null
}): Group[] {
  const tokens = tokenize(query)
  const pageResult = (p: NavItem): Result => ({
    key: `page:${p.to}`, kind: 'page', title: p.label, to: `/${slug}${p.to}`, icon: p.icon,
    subtitle: p.to.startsWith('/admin') ? 'Administración' : undefined
  })

  // ---- Sin texto: recientes, mi equipo y secciones ----
  if (!tokens.length) {
    const groups: Group[] = []
    if (recent.length) groups.push({ label: 'Recientes', items: recent })

    if (fav && !recent.some(r => r.key === `team:${fav.id}`)) {
      groups.push({
        label: 'Mi equipo',
        items: [{
          key: `team:${fav.id}`, kind: 'team', title: fav.name, subtitle: 'Equipo que sigues',
          to: `/${slug}/equipos/${fav.id}`, categoryId: fav.category_id, color: fav.primary_color
        }]
      })
    }
    groups.push({ label: 'Secciones', items: pages.filter(p => !p.to.startsWith('/admin')).map(pageResult) })
    return groups
  }

  const groups: Group[] = []

  // ---- "Toros vs Águilas": sus partidos entre sí ----
  const versus = splitVersus(query)
  if (versus && index) {
    const [a, b] = versus.map(tokenize)
    const hits = (name: string, t: string[]) => scoreText(name, t) > 0
    const between = index.matches
      .filter(m =>
        (hits(m.local_team.name, a) && hits(m.visit_team.name, b)) ||
        (hits(m.local_team.name, b) && hits(m.visit_team.name, a)))
      .sort((x, y) => matchWhen(y).localeCompare(matchWhen(x)))
      .slice(0, 8)
      .map(m => matchResult(m, slug))

    // Mejoras · A7: "Toros vs Águilas" también ofrece compararlos.
    const best = (t: string[]) => index.teams
      .map(team => ({ team, s: scoreText(team.name, t) }))
      .filter(x => x.s > 0)
      .sort((x, y) => y.s - x.s)
    const left = best(a)
    const pair = left
      .map(l => ({ l: l.team, r: best(b).find(r => String(r.team.category_id) === String(l.team.category_id) && String(r.team.id) !== String(l.team.id))?.team }))
      .find(x => x.r)
    const compare: Result[] = pair?.r ? [{
      key: `compare:${pair.l.id}:${pair.r.id}`, kind: 'page', icon: StatsIcon,
      title: `Comparar ${pair.l.name} y ${pair.r.name}`, subtitle: pair.l.categoryName,
      to: `/${slug}/comparar?a=${pair.l.id}&b=${pair.r.id}`, categoryId: pair.l.category_id
    }] : []

    if (between.length || compare.length) {
      return [
        ...(compare.length ? [{ label: 'Comparar', items: compare }] : []),
        ...(between.length ? [{ label: 'Partidos entre ellos', items: between }] : [])
      ]
    }
  }

  if (index) {
    const teams = index.teams
      .map(t => ({ t, s: scoreText(t.name, tokens, [t.categoryName]) + (fav && String(fav.id) === String(t.id) ? 5 : 0) }))
      .filter(x => x.s > 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, 5)

    if (teams.length) {
      groups.push({
        label: 'Equipos',
        items: teams.map(({ t }) => ({
          key: `team:${t.id}`, kind: 'team', title: t.name, subtitle: t.categoryName,
          to: `/${slug}/equipos/${t.id}`, categoryId: t.category_id, logoUrl: t.logo_url, color: t.primary_color
        }))
      })
    }

    const players = index.players
      .map(p => ({ p, s: scoreText(p.name, tokens, [p.team.name, p.number != null ? String(p.number) : '', p.position || '']) }))
      .filter(x => x.s > 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, 6)

    if (players.length) {
      groups.push({
        label: 'Jugadores',
        items: players.map(({ p }) => ({
          key: `player:${p.id}`, kind: 'player', title: p.name,
          subtitle: [p.number != null && p.number !== '' ? `#${p.number}` : null, p.team.name, p.team.categoryName].filter(Boolean).join(' · '),
          to: `/${slug}/jugadores/${p.id}`, categoryId: p.team.category_id, logoUrl: p.image_url, color: p.team.primary_color
        }))
      })
    }

    // Partidos de los equipos que mejor coinciden (solo si el nombre del
    // equipo coincide de verdad, no por la categoría).
    const strongTeams = teams.filter(x => scoreText(x.t.name, tokens) > 0).slice(0, 2).map(x => String(x.t.id))
    const matches = matchesForTeams(index, strongTeams, slug)
    if (matches.length) groups.push({ label: 'Partidos', items: matches })
  }

  const pageHits = pages
    .map(p => ({ p, s: scoreText(p.label, tokens) }))
    .filter(x => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .slice(0, 4)
  if (pageHits.length) groups.push({ label: 'Secciones', items: pageHits.map(x => pageResult(x.p)) })

  return groups
}

function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <>
      {highlightParts(text, tokens).map((part, i) =>
        part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>
      )}
    </>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="gs-icon">
      <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function ResultVisual({ item }: { item: Result }) {
  if (item.kind === 'page') {
    const Icon = item.icon
    return <span className="gs-visual gs-visual--page">{Icon ? <Icon /> : '→'}</span>
  }
  if (item.kind === 'match') {
    const m = item.match
    if (!m) return <span className="gs-visual gs-visual--page">vs</span>
    return (
      <span className="gs-visual gs-visual--match">
        <TeamLogo logoUrl={m.local_team.logo_url} name={m.local_team.name} className="gs-mini-logo" alt="" />
        <TeamLogo logoUrl={m.visit_team.logo_url} name={m.visit_team.name} className="gs-mini-logo" alt="" />
      </span>
    )
  }
  if (item.kind === 'player') {
    return item.logoUrl
      ? <img className="gs-visual gs-visual--player" src={item.logoUrl} alt="" loading="lazy" />
      : <span className="gs-visual gs-visual--player gs-initials" style={{ background: item.color || undefined }}>{getInitials(item.title)}</span>
  }
  return <TeamLogo logoUrl={item.logoUrl} name={item.title} className="gs-visual gs-visual--team" alt="" />
}

function ResultTrail({ item }: { item: Result }) {
  const m = item.match
  if (item.kind === 'match' && m && isFinished(m)) {
    return <span className="gs-score">{m.local_points}<i>–</i>{m.visit_points}</span>
  }
  return <span className="gs-enter" aria-hidden="true">↵</span>
}

type Props = {
  leagueSlug: string
  publicItems: NavItem[]
  adminGroups?: NavGroup[]
  className?: string
}

export default function GlobalSearch({ leagueSlug, publicItems, adminGroups = [], className = '' }: Props) {
  const leagueCtx = useOptionalLeague()
  const leagueId = leagueCtx?.league?.id
  const { categories, category, setCategory } = useCategory()
  const navigate = useNavigate()

  const [open, setOpen] = useState(false)
  const [warm, setWarm] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<Recent[]>([])
  const { favorite } = useFavoriteTeam()

  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const { index, loading, error, hasCategories } = useSearchIndex(open || warm)

  const pages: NavItem[] = [...publicItems, COMPARE_PAGE, ...adminGroups.flatMap(g => g.items)]
  const groups = buildGroups({ query, index, slug: leagueSlug, pages, recent, fav: favorite })
  const flat = groups.flatMap(g => g.items)
  const groupStarts = groups.map((_, gi) => groups.slice(0, gi).reduce((n, g) => n + g.items.length, 0))
  const tokens = tokenize(query)
  const current = Math.min(active, Math.max(flat.length - 1, 0))

  function openSearch() {
    setRecent(readRecent(leagueId))
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setQuery('')
    setActive(0)
  }

  // ⌘K / Ctrl+K desde cualquier lado; "/" si no estás escribiendo.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (open) close()
        else openSearch()
        return
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const el = e.target as HTMLElement | null
        const typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
        if (!typing) {
          e.preventDefault()
          openSearch()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Al abrir: foco al campo y sin scroll de fondo. Al cerrar: foco de vuelta al botón.
  useEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      document.body.style.overflow = previousOverflow
      if (trigger && trigger.offsetParent !== null) trigger.focus({ preventScroll: true })
    }
  }, [open])

  // Mantener visible la opción activa.
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, current, query])

  function choose(item: Result | undefined) {
    if (!item) return
    saveRecent(leagueId, item)
    if (item.categoryId != null && String(item.categoryId) !== String(category?.id)) {
      const target = (categories || []).find(c => String(c.id) === String(item.categoryId))
      if (target) setCategory(target)
    }
    close()
    navigate(item.to)
  }

  function clearRecent() {
    try { localStorage.removeItem(RECENT_PREFIX + leagueId) } catch { /* nada */ }
    setRecent([])
    setActive(0)
    inputRef.current?.focus()
  }

  function onInputKey(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(flat.length ? (current + 1) % flat.length : 0)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(flat.length ? (current - 1 + flat.length) % flat.length : 0)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(flat[current])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (query) { setQuery(''); setActive(0) } else close()
    }
  }

  const shortcut = isMac() ? '⌘K' : 'Ctrl K'

  let status: ReactNode = null
  if (tokens.length && !flat.length) {
    if (loading) status = <p className="gs-status">Buscando en la temporada…</p>
    else if (error) status = <p className="gs-status">No pudimos cargar los datos. Revisa tu conexión e intenta de nuevo.</p>
    else if (!hasCategories) status = <p className="gs-status">Esta temporada todavía no tiene categorías.</p>
    else status = (
      <p className="gs-status">
        Nada con “{query.trim()}”.
        <small>Prueba con parte del nombre, un número de jersey (#12) o “equipo vs equipo”.</small>
      </p>
    )
  }

  const dialog = open ? createPortal(
    <div className="gs-root">
      <div className="gs-scrim" onClick={close} />
      <div className="gs-panel" role="dialog" aria-modal="true" aria-label="Buscar en la liga">
        <div className="gs-field">
          <SearchIcon />
          <input
            ref={inputRef}
            className="gs-input"
            type="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={onInputKey}
            placeholder="Equipos, jugadores, partidos…"
            role="combobox"
            aria-expanded="true"
            aria-controls="gs-listbox"
            aria-activedescendant={flat[current] ? `gs-opt-${current}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          {loading && tokens.length > 0 && flat.length > 0 && <span className="gs-spinner" aria-label="Cargando" />}
          <button type="button" className="gs-close" onClick={close}>
            <span className="gs-close-text">Cerrar</span>
            <kbd className="gs-close-kbd">esc</kbd>
          </button>
        </div>

        <div className="gs-results" id="gs-listbox" role="listbox" aria-label="Resultados" ref={listRef}>
          {groups.map((group, gi) => {
            const start = groupStarts[gi]
            return (
              <div className="gs-group" key={group.label} role="group" aria-label={group.label}>
                <div className="gs-group-head">
                  <span>{group.label}</span>
                  {group.label === 'Recientes' && (
                    <button type="button" className="gs-clear" onClick={clearRecent}>Borrar</button>
                  )}
                </div>
                {group.items.map((item, i) => {
                  const idx = start + i
                  const selected = idx === current
                  return (
                    <div
                      key={item.key}
                      id={`gs-opt-${idx}`}
                      role="option"
                      aria-selected={selected}
                      className={`gs-item gs-item--${item.kind}${selected ? ' is-active' : ''}`}
                      onMouseMove={() => { if (!selected) setActive(idx) }}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => choose(item)}
                    >
                      <ResultVisual item={item} />
                      <span className="gs-text">
                        <span className="gs-title"><Highlight text={item.title} tokens={tokens} /></span>
                        {item.subtitle && <span className="gs-sub">{item.subtitle}</span>}
                      </span>
                      <ResultTrail item={item} />
                    </div>
                  )
                })}
              </div>
            )
          })}
          {status}
        </div>

        <div className="gs-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> moverte</span>
          <span><kbd>↵</kbd> abrir</span>
          <span><kbd>esc</kbd> cerrar</span>
          <span className="gs-foot-scope">Toda la temporada · todas las categorías</span>
        </div>
      </div>
    </div>,
    document.body
  ) : null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`gs-trigger ${className}`.trim()}
        onClick={openSearch}
        onPointerEnter={() => setWarm(true)}
        onFocus={() => setWarm(true)}
        aria-label="Buscar equipos, jugadores y partidos"
        aria-keyshortcuts="Meta+K Control+K /"
      >
        <SearchIcon />
        <span className="gs-trigger-label">Buscar</span>
        <kbd className="gs-trigger-kbd">{shortcut}</kbd>
      </button>
      {dialog}
    </>
  )
}
