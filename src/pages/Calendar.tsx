import { playDate } from '../utils/reschedule'
import { useEffect } from 'react'
import { useState } from "react"
import { useRef } from "react"

import CalendarDay from "../components/calendar/CalendarDay"
import Loader from '../components/common/Loader'
import CategorySwitcher from '../components/filters/CategorySwitcher'
import { PillGroup, Segmented } from '../components/ui'

import { useLeague } from '../context/LeagueContext'
import { useSeason } from '../context/SeasonContext'
import { useCategory } from '../context/CategoryContext'

import { getMatchDaysByCategoryIds } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'

import "./Calendar.css"

function Calendar() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { categories } = useCategory()

  const calendarConfig = {
    startHour: season?.start_hour,
    endHour: season?.end_hour,
    stepMinutes: season?.step_minutes,
    matchDuration: season?.match_duration_minutes
  }
  const [matchdays, setMatchdays] = useState([])
  const [loadingMatchdays, setLoadingMatchdays] = useState(true)

  useEffect(() => {
    if (!categories || categories.length === 0) return

    async function loadMatchdays() {
      try {
        setLoadingMatchdays(true)

        const categoryById = new Map()
        categories.forEach(cat => categoryById.set(cat.id, cat))

        const categoryIds = categories.map(cat => cat.id)
        const matchdaysData = await getMatchDaysByCategoryIds(categoryIds)
        const ids = matchdaysData.map(md => md.id)
        const matches = ids.length ? await getMatchesByMatchDayIds(ids) : []

        const matchesMap = new Map()
        matches.forEach(match => {
          if (!matchesMap.has(match.matchday_id)) {
            matchesMap.set(match.matchday_id, [])
          }
          matchesMap.get(match.matchday_id).push(match)
        })

        // Todas las categorías comparten un mismo calendario: se agrupan
        // las jornadas por fecha (cada categoría tiene su propia jornada,
        // pero si caen el mismo día se muestran juntas en una sola sección).
        // Mejoras · B3: cada partido va en la fecha en que se juega (un
        // partido reprogramado sale en su nueva noche como "pendiente").
        const daysByDate = new Map()
        const dayFor = date => {
          if (!daysByDate.has(date)) daysByDate.set(date, { id: date, date, names: new Set(), games: [] })
          return daysByDate.get(date)
        }
        matchdaysData.forEach(md => {
          const category = categoryById.get(md.category_id)
          const games = (matchesMap.get(md.id) || []).map(game => ({ ...game, category }))
          const stays = games.filter(g => (playDate(g, md.date) || md.date) === md.date)

          if (stays.length || !games.length) {
            const day = dayFor(md.date)
            day.names.add(md.name)
            day.games.push(...stays)
          }
          games.filter(g => !stays.includes(g)).forEach(g => {
            const day = dayFor(playDate(g, md.date))
            day.names.add(`pendiente de la ${md.name}`)
            day.games.push(g)
          })
        })

        const days = Array.from(daysByDate.values())
          .map(day => ({ ...day, name: [...day.names].join(' · ') }))
          .sort((a, b) => a.date.localeCompare(b.date))

        setMatchdays(days)
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingMatchdays(false)
      }
    }

    loadMatchdays()
  }, [categories])

  // Rediseño 2027: filtro por categoría (todas juntas por defecto) y
  // selector de vista: lista (marcadores en línea) u horario (grid de horas).
  const [catFilter, setCatFilter] = useState('Todas')
  const [view, setView] = useState<'Lista' | 'Horario'>('Lista')
  const catOptions = ['Todas', ...Array.from(new Set((categories || []).map(c => c.type || c.name).filter(Boolean)))] as string[]
  const visibleDays = catFilter === 'Todas'
    ? matchdays
    : matchdays.map(md => ({ ...md, games: md.games.filter(g => (g.category?.type || g.category?.name) === catFilter) }))

  const [activeJornadaId, setActiveJornadaId] = useState<string | null>(null)
  const scrollContainerRef = useRef(null)
  const dayRefs = useRef<Record<string, HTMLElement | null>>({})
  const pillRefs = useRef<Record<string, HTMLAnchorElement | null>>({})

  useEffect(() => {
    if (!matchdays.length) return
    setActiveJornadaId(prev => prev ?? matchdays[0].id)
  }, [matchdays])

  useEffect(() => {
    const container = scrollContainerRef.current
    if (!matchdays.length || !container) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter(entry => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)

        if (visible.length > 0) {
          setActiveJornadaId((visible[0].target as HTMLElement).dataset.jornadaId)
        }
      },
      // La página ya no tiene su propia caja de scroll: se observa contra la ventana.
      { root: null, rootMargin: '-20% 0px -70% 0px', threshold: 0 }
    )

    Object.values(dayRefs.current).forEach(el => el && observer.observe(el))

    return () => observer.disconnect()
  }, [matchdays])

  useEffect(() => {
    if (!activeJornadaId) return
    pillRefs.current[activeJornadaId]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest'
    })
  }, [activeJornadaId])

  const isDataLoading = !league || loadingMatchdays
  const [showLoader, setShowLoader] = useState(true)

  useEffect(() => {
    if (!isDataLoading) {
      setShowLoader(false)
      return
    }

    setShowLoader(true)

    const timeout = setTimeout(() => {
      setShowLoader(false)
    }, 4000)

    return () => clearTimeout(timeout)
  }, [isDataLoading])


  return (
    <div className="app-layout">
      <Loader show={showLoader} label="Cargando..." />
      <main className="calendar-container" ref={scrollContainerRef}>
        <CategorySwitcher categories={[]} active={null} onChange={() => {}} title="Calendario" eyebrow={season?.name} />

        <div className="calendar-toolbar">
          {catOptions.length > 2 && (
            <PillGroup label="Categoría" options={catOptions} value={catFilter} onChange={setCatFilter} />
          )}
          <Segmented label="Vista del calendario" options={['Lista', 'Horario']} value={view} onChange={setView} />
        </div>

        {matchdays.length > 1 && (
          <nav className="jornada-nav" aria-label="Jornadas">
            {matchdays.map(md => (
              <a
                key={md.id}
                href={`#jornada-${md.id}`}
                ref={el => { pillRefs.current[md.id] = el }}
                className={`jornada-pill ${activeJornadaId === md.id ? 'active' : ''}`}
                aria-current={activeJornadaId === md.id ? 'true' : undefined}
              >
                {md.name}
              </a>
            ))}
          </nav>
        )}

        {!loadingMatchdays && matchdays.length === 0 ? (
          <p className="empty-state">
            Aún no hay jornadas programadas
          </p>
        ) : (
          <div className="jornada-list">
            {visibleDays.map(md => (
              <div key={md.id} ref={el => { dayRefs.current[md.id] = el }} data-jornada-id={md.id} className="jornada-anchor">
                <CalendarDay matchday={md} calendarConfig={calendarConfig} view={view === 'Lista' ? 'list' : 'grid'} />
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}


export default Calendar
