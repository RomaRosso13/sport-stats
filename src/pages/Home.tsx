import { useEffect, useState } from "react";
import type { CSSProperties } from "react"
import { Link } from "react-router-dom"

import PositionTable from '../components/team/PositionTable'
import PowerRanking from '../components/team/PowerRanking'
import { powerRanking } from '../utils/powerRanking'
import NextGameDay from '../components/calendar/NextGameDay'
import RecentResults from '../components/calendar/RecentResults'
import StatsTable from '../components/team/StatsTable'
import CategorySwitcher from "../components/filters/CategorySwitcher"
import Loader from '../components/common/Loader'
import LeagueNotFound from '../components/common/LeagueNotFound'
import HeroSlider from '../components/home/HeroSlider'
import MyTeamBand from '../components/home/MyTeamBand'
import PlayoffBracket from '../components/match/PlayoffBracket'
import FeaturedMatch from '../components/home/FeaturedMatch'
import { pickFeaturedMatch } from '../utils/pickFeaturedMatch'

import { useSeason } from "../context/SeasonContext"
import { useLeague } from '../context/LeagueContext'
import { useCategory } from '../context/CategoryContext';

import { getMatchDaysByCategoryId } from '../services/matchday.service'
import { getMatchesByMatchDayIds } from '../services/match.service'
import { getIndividualStatsByCategory } from '../services/individual_stats.service'
import { getTeamsByCategoryId } from '../services/team.service'
import { getHeroImagesByLeagueId } from '../services/league_hero_image.service'

import { calculateTable } from '../utils/calculateTable'
import { countsForStandings, isScrimmage, PLAYOFF_STAGES } from '../utils/matchStages'
import { getNextGameDay } from '../utils/getNextGameDay'
import { getRecentResults } from '../utils/getRecentResults'
import { classifyTopPlayersByStats } from '../utils/classifyTopPlayersByStats'
import { ALL_STAT_KEYS, getStatKeys, getStatLabels } from '../constants/statFields'
import { HOME_MODULE_SIZES } from '../constants/homeModules'
import { normalizeTheme } from '../utils/leagueTheme'

import './Home.css'

// Acomoda una lista ORDENADA de keys de módulos activos en "filas": una
// 'full' se queda sola en su franja; una 'main' recoge hasta 2 'side' que
// vengan justo después de ella en el orden para acompañarla; una 'side'
// suelta (sin una 'main' justo antes) cae en su propia fila. Mismo motor
// que ya se mostró y se aprobó en la previsualización.
function buildHomeRows(keys) {
  const rows = []
  let i = 0

  while (i < keys.length) {
    const key = keys[i]
    const size = HOME_MODULE_SIZES[key]

    if (size === 'main') {
      const side = []
      let j = i + 1
      while (j < keys.length && HOME_MODULE_SIZES[keys[j]] === 'side' && side.length < 2) {
        side.push(keys[j])
        j++
      }
      rows.push({ type: 'split', main: key, side })
      i = j
    } else {
      rows.push({ type: 'full', key })
      i++
    }
  }

  return rows
}

function Home() {
  const { season, loading: seasonLoading } = useSeason()
  const { league, loading: leagueLoading } = useLeague()
  const { categories, category, setCategory } = useCategory()
  const [matchdays, setMatchdays] = useState([])
  const [teams, setTeams] = useState([])
  const [loadingMatchdays, setLoadingMatchdays] = useState(true)
  const [ stats, setStats ] = useState([])
  const [heroImages, setHeroImages] = useState([])

  useEffect(() => {
    if (!league?.id) {
      setHeroImages([])
      return
    }

    let isMounted = true

    async function loadHeroImages() {
      try {
        const images = await getHeroImagesByLeagueId(league.id)
        if (isMounted) setHeroImages(images || [])
      } catch (err) {
        console.error(err)
      }
    }

    loadHeroImages()

    return () => {
      isMounted = false
    }
  }, [league?.id])

  useEffect(() => {
    if (!category) {
      setTeams([])
      setMatchdays([])
      setStats([])
      setLoadingMatchdays(false)
      return
    }

    async function loadMatchdays() {
      try {
        setLoadingMatchdays(true)
        const teamsData = await getTeamsByCategoryId(category.id)
        const individualStats = await getIndividualStatsByCategory(category.id)
        const matchdaysData = await getMatchDaysByCategoryId(category.id)
        const ids = matchdaysData.map(md => md.id)
        const matches = await getMatchesByMatchDayIds(ids)

        const matchesMap = {}
        matches.forEach(match => {
          const id = match.matchday_id
          if (!matchesMap[id]) matchesMap[id] = []
          matchesMap[id].push(match)
        })

        const combined = matchdaysData.map(md => ({ ...md,
          games: matchesMap[md.id] || []
        }))

        setTeams(teamsData || [])
        setMatchdays(combined)
        setStats(individualStats)

      } catch (err) {
        console.error(err)
      } finally {
        setLoadingMatchdays(false)
      }
    }

    loadMatchdays()
  }, [category?.id])

  const matches = matchdays.flatMap(j => j.games).filter(m => !isScrimmage(m.type))
  // Se calcula con TODOS los equipos/partidos (para que el récord del rival
  // de un equipo desactivado siga siendo correcto), y solo después se
  // esconde la fila del equipo desactivado.
  const activeTeamIds = new Set(teams.filter(t => t.active !== false).map(t => t.id))
  const calculatedTable = calculateTable(matches.filter(m => countsForStandings(m.type)), teams, league?.tiebreaker_config).filter(row => activeTeamIds.has(row.id))
  const nextGameDay = getNextGameDay(matchdays)
  const recentResults = getRecentResults(matchdays, 4)
  const leaderboard = classifyTopPlayersByStats(stats, ALL_STAT_KEYS)
  const statLabels = getStatLabels(league)
  // Mejoras · C1 — mismo orden de siempre (TD, pase, Int., sack) y luego las propias.
  const HOME_ORDER = ['touchdown', 'touchdown_pass', 'interceptions', 'sacks']
  const homeStatKeys = getStatKeys(league).sort((a, b) => {
    const ia = HOME_ORDER.indexOf(a), ib = HOME_ORDER.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
  })
  const leaderCards = homeStatKeys.map((key, i) => (
    <StatsTable key={key} title={statLabels[key]} statKey={key} data={leaderboard[key]} index={i} />
  ))

  // Mismo cálculo que Playoffs.tsx, para el módulo "Cuadro de Eliminación".
  const playoffMatches = matches.filter(m => PLAYOFF_STAGES.includes(m.type))
  const matchesByStage = {}
  PLAYOFF_STAGES.forEach(stage => {
    matchesByStage[stage] = playoffMatches
      .filter(m => m.type === stage)
      .sort((a, b) => `${a.date} ${a.hour}`.localeCompare(`${b.date} ${b.hour}`))
  })
  const finalMatch = matchesByStage['Final']?.[0]
  const champion = finalMatch && finalMatch.status === 'Terminado'
    ? (finalMatch.local_points > finalMatch.visit_points ? finalMatch.local_team : finalMatch.visit_team)
    : null

  const isLoading = leagueLoading || seasonLoading || !league || loadingMatchdays

  if (!leagueLoading && !league) {
    return <LeagueNotFound/>
  }

  // Un módulo por key — cada uno trae su propio "home-card" ya armado.
  function renderHomeModule(key) {
    switch (key) {
      case 'stats':
        return (
          <>
            <h2 className="stats-section-title">Líderes de la Temporada</h2>
            <div className="cards-row">
              {leaderCards}
            </div>
          </>
        )
      case 'standings':
        return (
          <div className="home-card positions-wrapper">
            <h2 className="card-title">Tabla de Posiciones</h2>
            <div className="card-body">
              <PositionTable table={calculatedTable} matchdays={matchdays} />
            </div>
          </div>
        )
      case 'bracket':
        return (
          <div className="home-card">
            <h2 className="card-title">Cuadro de Eliminación</h2>
            <div className="card-body">
              {playoffMatches.length === 0 ? (
                <p className="empty-bracket">Aún no hay partidos de playoffs registrados</p>
              ) : (
                <PlayoffBracket matchesByStage={matchesByStage} championId={champion?.id} />
              )}
            </div>
          </div>
        )
      case 'banner':
        if (heroImages.length === 0) return null
        return (
          <div className="home-card">
            <div className="card-body">
              <HeroSlider images={heroImages} />
            </div>
          </div>
        )
      case 'results':
        return (
          <div className="home-card">
            <h2 className="card-title">Resultados Recientes</h2>
            <div className="card-body">
              <RecentResults games={recentResults} />
            </div>
          </div>
        )
      case 'power': {
        const rows = powerRanking(matches.filter(m => countsForStandings(m.type)), teams.filter(t => t.active !== false))
        if (!rows.length) return null
        return (
          <div className="home-card">
            <h2 className="card-title">Ranking de Poder</h2>
            <div className="card-body">
              <PowerRanking rows={rows} leagueSlug={league.slug} compact limit={5} />
              <Link className="home-card-more fs-underline" to={`/${league.slug}/tabla?vista=ranking`}>Ver ranking completo</Link>
            </div>
          </div>
        )
      }
      case 'upcoming':
        return (
          <div className="home-card">
            <h2 className="card-title">Próximos partidos</h2>
            <div className="card-body">
              <NextGameDay data={nextGameDay} standings={calculatedTable} />
            </div>
          </div>
        )
      default:
        return null
    }
  }

  // Mientras una liga no guarde nada en Configuración General, su Inicio
  // sigue exactamente igual que siempre (sin pasar por el motor de filas de
  // abajo) — así ninguna liga existente ve un cambio sin haberlo pedido.
  const hasCustomModules = Array.isArray(league?.home_modules_config) && league.home_modules_config.length > 0

  // Mejoras · B1.1 — Identidad: foto de portada y diseño del Inicio
  // (Noticia: la crónica primero · Marcador: el partido destacado arriba ·
  // Tabla: la tabla y los módulos antes que la crónica).
  const identity = normalizeTheme(league?.theme)
  const homeLayout = identity.home_layout
  const coverUrl = identity.cover_url
  const featured = homeLayout === 'marcador' ? pickFeaturedMatch(matches) : null
  const featuredLabel = featured ? matchdays.find(md => String(md.id) === String(featured.matchday_id))?.name : null

  let enabledModuleKeys = hasCustomModules
    ? league.home_modules_config
        .filter(m => m.enabled)
        .map(m => m.key)
        .filter(key => key !== 'banner' || heroImages.length > 0)
    : []
  if (homeLayout === 'tabla' && enabledModuleKeys.includes('standings')) {
    enabledModuleKeys = ['standings', ...enabledModuleKeys.filter(k => k !== 'standings')]
  }

  const homeRows = hasCustomModules ? buildHomeRows(enabledModuleKeys) : []


  const leadersBlock = (
    <>
      <h2 className="stats-section-title">Líderes de la Temporada</h2>
      <div className="cards-row">
        {leaderCards}
      </div>
    </>
  )

  const tableBlock = (
    <div className="home-layout">
      <div className="home-card positions-wrapper">
        <h2 className="card-title">Tabla de Posiciones</h2>
        <div className="card-body">
          <PositionTable table={calculatedTable} matchdays={matchdays} />
        </div>
      </div>

      <div className="right-column">
        {heroImages.length > 0 ? (
          <div className="home-card">
            <div className="card-body">
              <HeroSlider images={heroImages} />
            </div>
          </div>
        ) : (
          <>
            <div className="home-card">
              <h2 className="card-title">Resultados Recientes</h2>
              <div className="card-body">
                <RecentResults games={recentResults} />
              </div>
            </div>

            <div className="home-card">
              <h2 className="card-title">Próximos partidos</h2>
              <div className="card-body">
                <NextGameDay data={nextGameDay} standings={calculatedTable} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )

  const modulesBlock = hasCustomModules ? (
    <div className="home-rows">
      {homeRows.map((row, index) => {
        if (row.type === 'full') {
          return (
            <div key={index} className="home-row-full">
              {renderHomeModule(row.key)}
            </div>
          )
        }

        // Un módulo principal sin compañía lateral no debe quedarse a
        // medio ancho (lo que pasaría si se metiera en el grid de 2
        // columnas de .home-row-split con la segunda columna vacía) —
        // se renderiza como una fila completa, igual que uno 'full'.
        if (row.side.length === 0) {
          return (
            <div key={index} className="home-row-full home-row-main-alone">
              {renderHomeModule(row.main)}
            </div>
          )
        }

        return (
          <div key={index} className="home-row-split">
            <div className="main-slot">{renderHomeModule(row.main)}</div>
            <div className="home-row-side-stack">
              {row.side.map(key => <div key={key}>{renderHomeModule(key)}</div>)}
            </div>
          </div>
        )
      })}
    </div>
  ) : homeLayout === 'tabla' ? (
    <>
      {tableBlock}
      {leadersBlock}
    </>
  ) : (
    <>
      {leadersBlock}
      {tableBlock}
    </>
  )

  return (
    <div className="app-layout">
      <Loader show={isLoading} label="Cargando..." />
      <main className={`home-container ${hasCustomModules ? 'home-container--flow' : ''} home-layout--${homeLayout}`}>
        <div
          className={`home-masthead ${coverUrl ? 'has-cover' : ''}`}
          style={coverUrl ? ({ '--cover-url': `url("${coverUrl}")` } as CSSProperties) : undefined}
        >
          <CategorySwitcher
            categories={categories}
            active={category}
            onChange={setCategory}
            title={league?.name}
            eyebrow={season?.name || undefined}
          />
        </div>

        {league && category && !loadingMatchdays && (
          <MyTeamBand
            leagueSlug={league.slug}
            leagueName={league.name}
            category={category}
            categories={categories}
            setCategory={setCategory}
            matches={matches}
            table={calculatedTable}
          />
        )}

        {featured && !loadingMatchdays && <FeaturedMatch match={featured} leagueSlug={league.slug} label={featuredLabel} />}

        {/* Mejoras · A10: invitación a la quiniela si hay partidos por jugar. */}
        {league?.quiniela_enabled && !loadingMatchdays && matches.some(m => m.status === 'Pendiente' || m.status === 'Pospuesto') && (
          <Link className="home-quiniela" to={`/${league.slug}/quiniela`}>
            <span className="home-quiniela-eyebrow">Quiniela</span>
            <b>¿Quién gana la próxima jornada?</b>
            <span className="home-quiniela-cta">Vota con tu apodo →</span>
          </Link>
        )}

        {/* La crónica de la jornada vive solo en Resultados. */}
        {modulesBlock}
      </main>
    </div>
  )
}


export default Home
