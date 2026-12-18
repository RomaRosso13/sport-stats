import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import type { CSSProperties } from 'react'

import Loader from '../components/common/Loader'
import TeamLogo from '../components/common/TeamLogo'
import PlayerExportPanel from '../components/team/PlayerExportPanel'

import { useLeague } from '../context/LeagueContext'
import { useAuth } from '../context/AuthContext'
import { useSeason } from '../context/SeasonContext'

import PlayerRadarChart from '../components/team/PlayerRadarChart'
import PlayerMatchHistory from '../components/team/PlayerMatchHistory'
import PlayerCareer from '../components/history/PlayerCareer'
import PlayerDiscipline from '../components/team/PlayerDiscipline'

import { getPlayerById } from '../services/player.service.js'
import { getIndividualStatsByCategory } from '../services/individual_stats.service'
import { getAttendanceByPlayerId } from '../services/attendance.service'
import { classifyTopPlayersByStats } from '../utils/classifyTopPlayersByStats'
import { calculatePlayerGameLog } from '../utils/calculatePlayerGameLog'
import { ALL_STAT_KEYS, getStatKeys, getStatLabels } from '../constants/statFields'
import { isTooLightForPaper, isValidHex } from '../utils/colorMath'
import { Button, SectionHeader } from '../components/ui'

import './PlayerProfile.css'

function getInitial(name) {
  return name?.trim().charAt(0).toUpperCase() || "?"
}

function PlayerProfile() {
  const { league } = useLeague()
  const { playerId } = useParams()
  const statLabels = getStatLabels(league)
  const statKeys = getStatKeys(league)
  const STAT_SECTIONS = statKeys.map(key => ({ key, label: statLabels[key] }))

  const [player, setPlayer] = useState(null)
  const [stats, setStats] = useState(null)
  const [ranks, setRanks] = useState({})
  const [gameLog, setGameLog] = useState([])
  const [leagueMaxes, setLeagueMaxes] = useState({})
  const [attendance, setAttendance] = useState(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showExport, setShowExport] = useState(false)
  const { user } = useAuth()
  const { season } = useSeason()

  useEffect(() => {
    if (!playerId) return

    async function loadProfile() {
      try {
        setLoading(true)

        const [playerData, attendanceRows] = await Promise.all([
          getPlayerById(playerId),
          getAttendanceByPlayerId(playerId)
        ])

        // Un jugador desactivado se trata como si no existiera fuera del
        // Gestor de Equipos / Mi Equipo — esta pantalla pública no es
        // ninguna de las dos, así que no debe ser accesible ni por URL directa.
        if (!playerData?.active) {
          setPlayer(null)
          return
        }

        setPlayer(playerData)

        const totalMarked = attendanceRows.length
        const presentCount = attendanceRows.filter(row => row.present).length
        setAttendance({
          present: presentCount,
          total: totalMarked,
          rate: totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : null
        })

        const categoryId = playerData.team?.category_id

        if (categoryId) {
          const categoryStats = await getIndividualStatsByCategory(categoryId)

          // IndividualStats has one row per player per match, so totals/ranks
          // must be aggregated across every row for that player first.
          const leaderboards = classifyTopPlayersByStats(categoryStats, ALL_STAT_KEYS, Infinity)

          const ownStats = {}
          const rankInfo = {}

          ALL_STAT_KEYS.forEach(key => {
            const ranked = leaderboards[key] || []
            const position = ranked.findIndex(
              row => String(row.id) === String(playerId)
            )

            ownStats[key] = position >= 0 ? ranked[position][key] : 0
            rankInfo[key] = position >= 0
              ? { rank: position + 1, total: ranked.length }
              : null
          })

          const maxes = {}
          ALL_STAT_KEYS.forEach(key => {
            maxes[key] = (leaderboards[key] || [])[0]?.[key] || 1
          })

          setStats(ownStats)
          setRanks(rankInfo)
          setLeagueMaxes(maxes)
          setGameLog(calculatePlayerGameLog(playerId, categoryStats, ALL_STAT_KEYS))
        } else {
          setStats(Object.fromEntries(ALL_STAT_KEYS.map(k => [k, 0])))
          setRanks({})
          setLeagueMaxes({})
          setGameLog([])
        }
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadProfile()
  }, [playerId])

  const team = player?.team
  const attendanceLevel = attendance?.rate == null
    ? ''
    : attendance.rate >= 80 ? 'high' : attendance.rate >= 50 ? 'mid' : 'low'

  // Rediseño 2027: el dorsal gigante, hueco, con el color del equipo.
  const validColor = isValidHex(team?.primary_color)
  const teamColor = validColor ? team.primary_color : 'var(--ink)'
  const heroStyle = {
    '--c': teamColor,
    '--c-stroke': validColor && isTooLightForPaper(team.primary_color) ? 'var(--ink)' : teamColor,
  } as CSSProperties

  return (
    <div className="app-layout">
      <Loader show={loading} label="Cargando..." />
      {player && (
        <main className="player-profile-container">
          <div className="player-profile-topbar">
            {team && (
              <Link to={`/${league.slug}/equipos/${team.id}`} className="player-profile-back">
                ← {team.name}
              </Link>
            )}
            <div className="player-profile-actions">
              {team && (
                <Button variant="ghost" size="sm" to={`/${league.slug}/comparar?tipo=jugadores&a=${player.id}&cat=${team.category_id}`}>Comparar</Button>
              )}
              {user && stats && (
                <Button variant="ghost" size="sm" onClick={() => setShowExport(true)}>Descargar imagen</Button>
              )}
            </div>
          </div>

          <header className="pp-hero" style={heroStyle}>
            <span className="pp-hero-number fs-pop" aria-hidden="true">{player.number ?? '00'}</span>

            {player.image_url && !imageFailed ? (
              <img
                src={player.image_url}
                alt={player.name}
                className="player-profile-photo"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div className="player-profile-avatar" aria-hidden="true">{getInitial(player.name)}</div>
            )}

            <div className="player-profile-info">
              <span className="pp-hero-eyebrow">
                {[team?.category?.type, player.position].filter(Boolean).join(' · ') || 'Jugador'}
              </span>
              <h1 className="pp-hero-name fs-mask">
                <span>
                  {player.number != null && <span className="fs-sr-only">Número {player.number}, </span>}
                  {player.name}
                </span>
              </h1>

              {team && (
                <Link to={`/${league.slug}/equipos/${team.id}`} className="player-profile-team">
                  <TeamLogo logoUrl={team.logo_url} name={team.name} alt="" className="player-profile-team-logo" />
                  {team.name}
                </Link>
              )}
            </div>
          </header>

          {stats && (
            <section className="pp-numbers" aria-label="Estadísticas de la temporada">
              {STAT_SECTIONS.map(({ key, label }, i) => (
                <div key={key} className="pp-stat fs-rise" style={{ '--i': i } as CSSProperties}>
                  <span className="pp-stat-value">{stats[key]}</span>
                  <span className="pp-stat-label">{label}</span>
                  {ranks[key] && (
                    <span className={`pp-stat-rank ${ranks[key].rank === 1 ? 'is-first' : ''}`}>
                      #{ranks[key].rank} de {ranks[key].total}
                    </span>
                  )}
                </div>
              ))}
            </section>
          )}

          <div className="player-profile-layout">
            <div className="player-profile-main">
              <section className="pp-section">
                <SectionHeader title="Perfil" eyebrow="Contra el máximo de la liga en cada estadística" />
                <PlayerRadarChart values={stats || {}} maxes={leagueMaxes} statKeys={statKeys} statLabels={statLabels} />
              </section>

              <section className="pp-section">
                <SectionHeader title="Partido a partido" />
                <PlayerMatchHistory games={gameLog} statKeys={statKeys} statLabels={statLabels} />
              </section>
            </div>

            <div className="player-profile-side">
              <section className="pp-section">
                <SectionHeader title="Asistencia" />

                {attendance && attendance.total > 0 ? (
                  <div className="attendance-summary">
                    <span className={`attendance-rate-value ${attendanceLevel}`}>{attendance.rate}%</span>
                    <div className="attendance-bar-track">
                      <div className={`attendance-bar-fill ${attendanceLevel}`} style={{ width: `${attendance.rate}%` }} />
                    </div>
                    <span className="attendance-count">{attendance.present} de {attendance.total} partidos</span>
                  </div>
                ) : (
                  <p className="attendance-empty">Aún no hay asistencia registrada</p>
                )}
              </section>

              <PlayerDiscipline className="pp-section" playerId={playerId} />
            </div>
          </div>

          {league?.id && <PlayerCareer className="pp-section" leagueId={league.id} leagueSlug={league.slug} playerId={playerId} statLabels={statLabels} statKeys={statKeys} />}

          {showExport && (
            <PlayerExportPanel
              onClose={() => setShowExport(false)}
              league={league}
              season={season}
              player={player}
              stats={stats}
              ranks={ranks}
              statSections={STAT_SECTIONS}
              attendanceRate={attendance?.rate ?? null}
            />
          )}
        </main>
      )}
    </div>
  )
}

export default PlayerProfile
