import { useState, useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { flushSync } from 'react-dom'

import { useLeague } from '../../context/LeagueContext'
import { useCategory } from '../../context/CategoryContext'
import { useToast } from '../../context/ToastContext'

import CreateSeasonModal from '../../components/Admin/CreateSeasonModal'
import CreateCategoyModal from '../../components/Admin/CreateCategoryModal'
import CreateDivisionModal from '../../components/Admin/CreateDivisionModal'
import CloseSeasonModal from '../../components/Admin/CloseSeasonModal'
import LinkSeasonModal from '../../components/Admin/LinkSeasonModal'
import { reopenSeason } from '../../services/history.service.js'
import { useConfirm } from '../../context/ConfirmContext'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button, Field, SectionHeader, Toggle } from '../../components/ui'

import { getSeasonsByLeagueId, setSeasonActive, resetSeason as resetSeasonData } from '../../services/season.service.js'
import { getCategoriesBySeasonId, setCategoryActive, reorderCategories } from '../../services/category.service.js'
import { getDivisionsByCategoryId, setDivisionActive } from '../../services/division.service.js'
import { getTeamsByCategoryId } from '../../services/team.service.js'

import { getDivisionColorMap } from '../../utils/divisionColors'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion'
import './SeasonAdministrator.css'

// Rediseño 2027 · Gestor de temporada (maqueta "AdminTemporada"):
//
//   2027  Temporada 2027 · 3 categorías ............ ● ACTIVA
//   2026  Temporada 2026 ........................... ● ARCHIVADA
//   ─────────────────────────────────────────────────────────────
//   Categorías y divisiones                 │ Resetear temporada
//   Varonil   [Oro] [Plata] [+]  14 equipos ◉│ Escribe "Acepto"…
//
// Es dinámico: al elegir una temporada se cargan (una sola vez) sus
// categorías, divisiones y equipos; crear, editar, archivar y reordenar
// actualiza la lista en su lugar y lo recién creado se ilumina un momento.

type Season = { id: number; name: string; active: boolean; circuit?: string | null; closed_at?: string | null; previous_season_id?: number | null }
type Category = { id: number; type: string; active: boolean }
type Division = { id: number; name: string; active: boolean }

const FLASH_MS = 1600
const CONFIRM_WORD = 'Acepto'

// "Temporada 2027" → "2027"; si el nombre no trae año, sus iniciales.
function seasonMark(name: string) {
  const year = name.match(/\b(19|20)\d{2}\b/)
  if (year) return year[0]
  return name.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase()
}

function SeasonAdministrator () {
  const { league } = useLeague()
  const { category: globalCategory, setCategory: setGlobalCategory } = useCategory()
  const toast = useToast()
  const confirmDialog = useConfirm()
  const reducedMotion = usePrefersReducedMotion()

  const [seasons, setSeasons] = useState<Season[]>([])
  const [loadingSeasons, setLoadingSeasons] = useState(true)
  const [selectedSeasonId, setSelectedSeasonId] = useState<number | null>(null)
  // undefined = todavía no se carga · [] = cargada y vacía
  const [categoriesBySeason, setCategoriesBySeason] = useState<Record<number, Category[] | undefined>>({})
  const [divisionsByCategory, setDivisionsByCategory] = useState<Record<number, Division[] | undefined>>({})
  const [teamCountByCategory, setTeamCountByCategory] = useState<Record<number, number>>({})
  const [flashKey, setFlashKey] = useState<string | null>(null)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Temporadas cuyo árbol ya se pidió (para no cargarlo dos veces).
  const requestedSeasons = useRef(new Set<number>())

  // Modales
  const [seasonModal, setSeasonModal] = useState<{ editing: Season | null } | null>(null)
  const [categoryModal, setCategoryModal] = useState<{ seasonId: number; editing: Category | null } | null>(null)
  const [divisionModalCategoryId, setDivisionModalCategoryId] = useState<number | null>(null)
  const [closeModal, setCloseModal] = useState<Season | null>(null)
  const [linkModal, setLinkModal] = useState<Season | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [resetting, setResetting] = useState(false)

  // ---- Carga ---------------------------------------------------------------

  useEffect(() => {
    if (!league?.id) return
    let cancelled = false
    async function loadSeasons() {
      try {
        setLoadingSeasons(true)
        const all: Season[] = await getSeasonsByLeagueId(league.id)
        if (cancelled) return
        setSeasons(all)
        // Abre de inicio la primera temporada activa (o la primera).
        const first = all.find(s => s.active) || all[0]
        if (first) selectSeason(first.id)
      } catch (err) {
        console.error(err)
        toast.error('No se pudieron cargar las temporadas')
      } finally {
        if (!cancelled) setLoadingSeasons(false)
      }
    }
    loadSeasons()
    return () => { cancelled = true }
  }, [league?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadSeasonTree(seasonId: number) {
    try {
      const cats: Category[] = await getCategoriesBySeasonId(seasonId)
      const [divisionLists, teamLists] = await Promise.all([
        Promise.all(cats.map(c => getDivisionsByCategoryId(c.id))),
        Promise.all(cats.map(c => getTeamsByCategoryId(c.id).catch(() => [])))
      ])
      setDivisionsByCategory(prev => {
        const next = { ...prev }
        cats.forEach((c, i) => { next[c.id] = divisionLists[i] || [] })
        return next
      })
      setTeamCountByCategory(prev => {
        const next = { ...prev }
        cats.forEach((c, i) => { next[c.id] = (teamLists[i] || []).length })
        return next
      })
      setCategoriesBySeason(prev => ({ ...prev, [seasonId]: cats }))
    } catch (err) {
      console.error(err)
      toast.error('No se pudieron cargar las categorías')
      setCategoriesBySeason(prev => ({ ...prev, [seasonId]: [] }))
    }
  }

  function selectSeason(seasonId: number) {
    setSelectedSeasonId(seasonId)
    setConfirmText('')
    if (!requestedSeasons.current.has(seasonId)) {
      requestedSeasons.current.add(seasonId)
      loadSeasonTree(seasonId)
    }
  }

  // ---- Utilidades de "dinamismo" -------------------------------------------

  function flash(key: string) {
    if (flashTimer.current) clearTimeout(flashTimer.current)
    setFlashKey(key)
    flashTimer.current = setTimeout(() => setFlashKey(null), FLASH_MS)
  }
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current) }, [])

  // Cambios de orden con View Transitions: los renglones se deslizan a su
  // nuevo lugar en vez de saltar (si el navegador lo soporta).
  function withTransition(update: () => void) {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (reducedMotion || !doc.startViewTransition) { update(); return }
    doc.startViewTransition(() => flushSync(update))
  }

  // ---- Acciones --------------------------------------------------------------

  async function handleToggleSeasonActive(season: Season) {
    try {
      const updated: Season = await setSeasonActive(season.id, !season.active)
      setSeasons(prev => prev.map(s => (s.id === updated.id ? updated : s)))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar la temporada')
    }
  }

  function updateCategory(seasonId: number, updated: Category) {
    setCategoriesBySeason(prev => ({
      ...prev,
      [seasonId]: (prev[seasonId] || []).map(c => (c.id === updated.id ? updated : c)),
    }))
    if (globalCategory?.id === updated.id) setGlobalCategory(updated)
  }

  async function handleToggleCategoryActive(seasonId: number, cat: Category) {
    try {
      const updated: Category = await setCategoryActive(cat.id, !cat.active)
      updateCategory(seasonId, updated)
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar la categoría')
    }
  }

  async function handleMoveCategory(seasonId: number, cat: Category, direction: -1 | 1) {
    const list = categoriesBySeason[seasonId] || []
    const from = list.findIndex(c => c.id === cat.id)
    const to = from + direction
    if (to < 0 || to >= list.length) return

    const reordered = [...list]
    ;[reordered[from], reordered[to]] = [reordered[to], reordered[from]]
    withTransition(() => setCategoriesBySeason(prev => ({ ...prev, [seasonId]: reordered })))

    try {
      await reorderCategories(reordered.map(c => c.id))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar el orden de las categorías')
      withTransition(() => setCategoriesBySeason(prev => ({ ...prev, [seasonId]: list })))
    }
  }

  async function handleToggleDivisionActive(categoryId: number, division: Division) {
    try {
      const updated: Division = await setDivisionActive(division.id, !division.active)
      setDivisionsByCategory(prev => ({
        ...prev,
        [categoryId]: (prev[categoryId] || []).map(d => (d.id === updated.id ? updated : d)),
      }))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar la división')
    }
  }

  // Mejoras · A8: después de cerrar/reabrir/copiar se recarga la lista.
  async function reloadSeasons(selectId?: number) {
    const all: Season[] = await getSeasonsByLeagueId(league.id)
    setSeasons(all)
    if (selectId) {
      requestedSeasons.current.delete(selectId)
      selectSeason(selectId)
    }
  }

  async function handleReopenSeason(season: Season) {
    const ok = await confirmDialog({
      title: `¿Reabrir ${season.name}?`,
      message: 'Se borra su resultado de la Historia y vuelve a estar activa. Podrás cerrarla de nuevo.',
      confirmLabel: 'Reabrir'
    })
    if (!ok) return
    try {
      await reopenSeason(season.id)
      await reloadSeasons()
      toast.success('Temporada reabierta')
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo reabrir la temporada')
    }
  }

  async function handleResetSeason(season: Season) {
    if (confirmText.trim() !== CONFIRM_WORD) return
    try {
      setResetting(true)
      await resetSeasonData(season.id)
      setConfirmText('')
      toast.success('Temporada reseteada: jornadas, partidos y estadísticas eliminados')
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo resetear la temporada')
    } finally {
      setResetting(false)
    }
  }

  // ---- Render ----------------------------------------------------------------

  const categoryModalSeason = categoryModal ? seasons.find(s => s.id === categoryModal.seasonId) : null

  const selected = seasons.find(s => s.id === selectedSeasonId) || null
  const cats = selected ? categoriesBySeason[selected.id] : undefined
  const canReset = confirmText.trim() === CONFIRM_WORD

  return (
    <div className="app-layout">
      <main className="season-admin-container">
        <AdminPageHeader showSeason={false}
          eyebrow={league?.name}
          title="Gestor de temporada"
          actions={<Button variant="accent" onClick={() => setSeasonModal({ editing: null })}>+ Nueva temporada</Button>}
        />

        {!loadingSeasons && seasons.length === 0 ? (
          <p className="empty-state">Aún no hay temporadas creadas.</p>
        ) : (
          <div className="adm-list st-seasons" role="list" aria-label="Temporadas">
            {loadingSeasons && <div className="st-skeleton" aria-label="Cargando temporadas"><span /><span /></div>}
            {seasons.map((season, index) => {
              const isSelected = season.id === selectedSeasonId
              const seasonCats = categoriesBySeason[season.id]
              return (
                <div
                  key={season.id}
                  role="listitem"
                  className={`st-sea ${isSelected ? 'is-selected' : ''} ${season.active ? 'is-active' : 'is-archived'} ${flashKey === `s${season.id}` ? 'is-flash' : ''}`}
                  style={{ '--i': Math.min(index, 10) } as CSSProperties}
                >
                  <button type="button" className="st-sea-main" aria-pressed={isSelected} onClick={() => selectSeason(season.id)}>
                    <span className={`st-sea-year adm-hollow ${season.active ? 'is-filled' : ''}`} aria-hidden="true">{seasonMark(season.name)}</span>
                    <span className="st-sea-text">
                      <b>{season.name}{season.circuit ? <span className="st-sea-circuit"> · {season.circuit}</span> : null}</b>
                      <span>
                        {seasonCats
                          ? `${seasonCats.length} categoría${seasonCats.length === 1 ? '' : 's'}`
                          : isSelected ? 'Cargando…' : 'Toca para ver sus categorías'}
                      </span>
                    </span>
                  </button>
                  <span className={`adm-state ${season.active ? 'is-live' : ''}`} style={{ '--state-c': season.active ? 'var(--accent)' : 'var(--muted)' } as CSSProperties}>
                    {season.closed_at ? 'Cerrada' : season.active ? 'Activa' : 'Archivada'}
                  </span>
                  <div className="st-actions">
                    <button type="button" className="st-action" onClick={() => setSeasonModal({ editing: season })} aria-label={`Editar ${season.name}`}>Editar</button>
                    {season.closed_at ? (
                      <button type="button" className="st-action" onClick={() => handleReopenSeason(season)}>Reabrir</button>
                    ) : (
                      <>
                        <button type="button" className="st-action" onClick={() => setCloseModal(season)}>Cerrar</button>
                        <button type="button" className="st-action" onClick={() => handleToggleSeasonActive(season)}>{season.active ? 'Archivar' : 'Reactivar'}</button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {selected && (
          <div className="adm-split" key={selected.id}>
            <section className="adm-main">
              <SectionHeader
                eyebrow={selected.name}
                title="Categorías y divisiones"
                action={<Button variant="ghost" size="sm" onClick={() => setCategoryModal({ seasonId: selected.id, editing: null })}>+ Categoría</Button>}
              />
              {cats === undefined ? (
                <div className="st-skeleton" aria-label="Cargando categorías"><span /><span /><span /></div>
              ) : cats.length === 0 ? (
                <p className="empty-state">Esta temporada aún no tiene categorías.</p>
              ) : (
                <ul className="st-cats" aria-label={`Categorías de ${selected.name}`}>
                  {cats.map((cat, index) => {
                    const divisions = divisionsByCategory[cat.id] || []
                    const colorById = getDivisionColorMap(divisions)
                    const teamCount = teamCountByCategory[cat.id]
                    return (
                      <li
                        key={cat.id}
                        className={`st-cat ${cat.active ? '' : 'is-archived'} ${flashKey === `c${cat.id}` ? 'is-flash' : ''}`}
                        style={{ '--i': index, viewTransitionName: `st-cat-${cat.id}` } as CSSProperties}
                      >
                        <button type="button" className="st-cat-name" onClick={() => setCategoryModal({ seasonId: selected.id, editing: cat })} aria-label={`Editar ${cat.type}`}>
                          {cat.type}
                        </button>

                        {/* Divisiones: chips de color; clic = archivar / reactivar */}
                        <div className="st-divisions" role="group" aria-label={`Divisiones de ${cat.type}`}>
                          {divisions.map((division, dIndex) => (
                            <button
                              key={division.id}
                              type="button"
                              className={`st-chip ${division.active ? '' : 'is-off'} ${flashKey === `d${division.id}` ? 'is-flash' : ''}`}
                              style={{ '--chip-c': colorById[division.id] || 'var(--ink)', '--i': dIndex } as CSSProperties}
                              aria-pressed={division.active}
                              title={division.active ? 'Clic para archivar' : 'Clic para reactivar'}
                              onClick={() => handleToggleDivisionActive(cat.id, division)}
                            >
                              <span className="st-chip-name">{division.name}</span>
                              <span className="fs-sr-only">{division.active ? ', activa. Archivar' : ', archivada. Reactivar'}</span>
                            </button>
                          ))}
                          <button type="button" className="st-chip st-chip--add" onClick={() => setDivisionModalCategoryId(cat.id)}>
                            + División
                          </button>
                        </div>

                        <span className="st-cat-teams">{teamCount == null ? '–' : teamCount} equipo{teamCount === 1 ? '' : 's'}</span>

                        <span className="st-order">
                          <button type="button" disabled={index === 0} onClick={() => handleMoveCategory(selected.id, cat, -1)} aria-label={`Subir ${cat.type}`}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
                          </button>
                          <button type="button" disabled={index === cats.length - 1} onClick={() => handleMoveCategory(selected.id, cat, 1)} aria-label={`Bajar ${cat.type}`}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                          </button>
                        </span>

                        <Toggle
                          checked={cat.active}
                          onChange={() => handleToggleCategoryActive(selected.id, cat)}
                          ariaLabel={`${cat.type} activa`}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <div className="adm-side st-side">
            <section className="st-history">
              <SectionHeader title="Historia" />
              <p className="st-reset-text">
                {selected.closed_at
                  ? <>Cerrada: su campeón, tabla final y líderes ya están en la Historia.</>
                  : <>Al terminar la temporada, <b>ciérrala</b> para que su campeón y sus récords pasen a la Historia.</>}
              </p>
              <div className="st-history-actions">
                {!selected.closed_at && <Button variant="accent" size="sm" onClick={() => setCloseModal(selected)}>Cerrar temporada</Button>}
                {seasons.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => setLinkModal(selected)}>Ligar con temporada anterior</Button>
                )}
              </div>
            </section>
            <section className="st-reset">
              <SectionHeader title="Resetear temporada" />
              <p className="st-reset-text">
                Borra para siempre las jornadas, partidos, marcadores, estadísticas y asistencia de <b>{selected.name}</b>.
                Se conservan sedes, categorías, equipos y jugadores.
                {!selected.closed_at && <> <b>Ciérrala antes</b> si quieres conservar su resultado en la Historia.</>}
              </p>
              <Field
                label={<>Escribe <b>{CONFIRM_WORD}</b> para confirmar</>}
                value={confirmText}
                onChange={e => setConfirmText(e.target.value)}
                placeholder={CONFIRM_WORD}
                autoComplete="off"
              />
              <Button
                variant="danger"
                block
                disabled={!canReset || resetting}
                onClick={() => handleResetSeason(selected)}
              >
                {resetting ? 'Reseteando…' : `Resetear ${selected.name}`}
              </Button>
            </section>
            </div>
          </div>
        )}
      </main>

      {seasonModal && (
        <CreateSeasonModal
          leagueId={league.id}
          season={seasonModal.editing}
          seasons={seasons}
          onClose={() => setSeasonModal(null)}
          onCreated={(newSeason: Season) => {
            setSeasons(prev => [newSeason, ...prev])
            requestedSeasons.current.add(newSeason.id)
            setCategoriesBySeason(prev => ({ ...prev, [newSeason.id]: [] }))
            setSelectedSeasonId(newSeason.id)
            flash(`s${newSeason.id}`)
          }}
          onSaved={(updated: Season) => {
            setSeasons(prev => prev.map(s => (s.id === updated.id ? updated : s)))
            flash(`s${updated.id}`)
          }}
        />
      )}
      {closeModal && (
        <CloseSeasonModal
          season={closeModal}
          seasons={seasons}
          tiebreakerConfig={league?.tiebreaker_config}
          onClose={() => setCloseModal(null)}
          onDone={async (created: Season | null) => {
            await reloadSeasons(created?.id)
            toast.success(created ? `Temporada cerrada y ${created.name} creada` : 'Temporada cerrada: ya está en la Historia')
            if (created) flash(`s${created.id}`)
          }}
        />
      )}
      {linkModal && (
        <LinkSeasonModal
          season={linkModal}
          seasons={seasons}
          onClose={() => setLinkModal(null)}
          onDone={summary => toast.success(`Historial ligado: ${summary.teams} equipos y ${summary.players} jugadores`)}
        />
      )}
      {categoryModal && categoryModalSeason && (
        <CreateCategoyModal
          seasonId={categoryModal.seasonId}
          category={categoryModal.editing}
          onClose={() => setCategoryModal(null)}
          onCreated={(newCategory: Category) => {
            setCategoriesBySeason(prev => ({ ...prev, [categoryModal.seasonId]: [...(prev[categoryModal.seasonId] || []), newCategory] }))
            setDivisionsByCategory(prev => ({ ...prev, [newCategory.id]: [] }))
            setTeamCountByCategory(prev => ({ ...prev, [newCategory.id]: 0 }))
            flash(`c${newCategory.id}`)
          }}
          onSaved={(updated: Category) => {
            updateCategory(categoryModal.seasonId, updated)
            flash(`c${updated.id}`)
          }}
        />
      )}
      {divisionModalCategoryId != null && (
        <CreateDivisionModal
          categoryId={divisionModalCategoryId}
          onClose={() => setDivisionModalCategoryId(null)}
          onCreated={(newDivision: Division) => {
            setDivisionsByCategory(prev => ({ ...prev, [divisionModalCategoryId]: [newDivision, ...(prev[divisionModalCategoryId] || [])] }))
            flash(`d${newDivision.id}`)
          }}
        />
      )}
    </div>
  )
}

export default SeasonAdministrator
