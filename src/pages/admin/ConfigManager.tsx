import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useSeason } from '../../context/SeasonContext'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'

import { updateSeasonCalendarConfig } from '../../services/season.service'
import { updateLeagueStatLabels, updateLeagueMembershipDate, updateLeagueTiebreakerConfig, updateLeagueHomeModulesConfig } from '../../services/league.service'
import { getPlatformSettings, updatePlatformReleaseNotes } from '../../services/platform_settings.service'
import { getHeroImagesByLeagueId, addHeroImage, deleteHeroImage } from '../../services/league_hero_image.service'
import { uploadImage } from '../../services/storage.service'
import { compressImage } from '../../utils/compressImage'
import { STAT_KEYS, DEFAULT_STAT_LABELS, getStatLabels } from '../../constants/statFields'
import { TIEBREAKER_LABELS, DEFAULT_TIEBREAKER_CONFIG } from '../../constants/tiebreakerCriteria'
import { HOME_MODULE_LABELS, HOME_MODULE_SIZES, getDefaultHomeModulesConfig, reconcileHomeModulesConfig } from '../../constants/homeModules'

import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import LeagueIdentityEditor from '../../components/Admin/LeagueIdentityEditor'
import { Button, Field, SectionHeader, Toggle } from '../../components/ui'

import './ConfigManager.css'

const DEFAULT_CALENDAR_CONFIG = {
  startHour: 20,
  endHour: 24,
  stepMinutes: 15,
  matchDurationMinutes: 40
}

// Rediseño 2027 · Configuración (maqueta "AdminConfig"): pestañas con
// subrayado animado; módulos y criterios como renglones numerados con
// flechas e interruptor. Cada bloque guarda por su cuenta.
function ConfigManager() {
  const [tab, setTab] = useState('general')
  const { league, refreshLeague } = useLeague()
  const { seasons, season: activeSeason } = useSeason()
  const { isSuperAdmin, isFullAdmin } = useLeagueMembership()

  // --- Membresía de la liga (solo SuperAdmin) ---
  const [membershipDate, setMembershipDate] = useState(league?.membership_valid_until || '')
  const [savingMembership, setSavingMembership] = useState(false)
  const [membershipError, setMembershipError] = useState('')
  const [membershipSaved, setMembershipSaved] = useState(false)

  async function handleSaveMembership(e) {
    e.preventDefault()

    try {
      setSavingMembership(true)
      setMembershipError('')
      setMembershipSaved(false)

      await updateLeagueMembershipDate(league.id, membershipDate)
      await refreshLeague()

      setMembershipSaved(true)
    } catch (err) {
      console.error(err)
      setMembershipError(err.message || 'No se pudo guardar la fecha de membresía')
    } finally {
      setSavingMembership(false)
    }
  }

  // --- Carrusel de fotos en Inicio (Admin y SuperAdmin) ---
  const [heroImages, setHeroImages] = useState([])
  const [uploadingHero, setUploadingHero] = useState(false)
  const [heroError, setHeroError] = useState('')
  const [deletingHeroId, setDeletingHeroId] = useState(null)

  useEffect(() => {
    if (!league?.id) return

    async function loadHeroImages() {
      try {
        const images = await getHeroImagesByLeagueId(league.id)
        setHeroImages(images || [])
      } catch (err) {
        console.error(err)
      }
    }

    loadHeroImages()
  }, [league?.id])

  async function handleHeroFilesSelected(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return

    try {
      setUploadingHero(true)
      setHeroError('')

      for (const file of files) {
        const compressed = await compressImage(file, { maxWidth: 1600, maxHeight: 900, quality: 0.82 })
        const url = await uploadImage(compressed, 'league-hero')
        const saved = await addHeroImage(league.id, url)
        setHeroImages(prev => [...prev, saved])
      }
    } catch (err) {
      console.error(err)
      setHeroError(err.message || 'No se pudieron subir una o más imágenes')
    } finally {
      setUploadingHero(false)
    }
  }

  async function handleDeleteHeroImage(id) {
    try {
      setDeletingHeroId(id)
      setHeroError('')
      await deleteHeroImage(id)
      setHeroImages(prev => prev.filter(img => img.id !== id))
    } catch (err) {
      console.error(err)
      setHeroError(err.message || 'No se pudo eliminar la imagen')
    } finally {
      setDeletingHeroId(null)
    }
  }

  // --- Notas de versión (globales, no por liga — solo SuperAdmin) ---
  const [releaseNotes, setReleaseNotes] = useState('')
  const [savingReleaseNotes, setSavingReleaseNotes] = useState(false)
  const [releaseNotesError, setReleaseNotesError] = useState('')
  const [releaseNotesSaved, setReleaseNotesSaved] = useState(false)

  useEffect(() => {
    if (!isSuperAdmin) return

    async function loadPlatformSettings() {
      try {
        const settings = await getPlatformSettings()
        setReleaseNotes(settings?.release_notes || '')
      } catch (err) {
        console.error(err)
      }
    }

    loadPlatformSettings()
  }, [isSuperAdmin])

  async function handleSaveReleaseNotes(e) {
    e.preventDefault()

    try {
      setSavingReleaseNotes(true)
      setReleaseNotesError('')
      setReleaseNotesSaved(false)

      await updatePlatformReleaseNotes(releaseNotes)

      setReleaseNotesSaved(true)
    } catch (err) {
      console.error(err)
      setReleaseNotesError(err.message || 'No se pudieron guardar las notas de versión')
    } finally {
      setSavingReleaseNotes(false)
    }
  }

  // --- Nombres de estadísticas ---
  const [statLabels, setStatLabels] = useState(getStatLabels(league))
  const [savingStatLabels, setSavingStatLabels] = useState(false)
  const [statLabelsError, setStatLabelsError] = useState('')
  const [statLabelsSaved, setStatLabelsSaved] = useState(false)

  function handleStatLabelChange(key, value) {
    setStatLabels(prev => ({ ...prev, [key]: value }))
    setStatLabelsSaved(false)
  }

  async function handleSaveStatLabels(e) {
    e.preventDefault()

    try {
      setSavingStatLabels(true)
      setStatLabelsError('')
      setStatLabelsSaved(false)

      await updateLeagueStatLabels(league.id, statLabels)

      setStatLabelsSaved(true)
      // Recarga para que toda la app (Header, Inicio, etc.) tome los nombres nuevos.
      window.location.reload()
    } catch (err) {
      console.error(err)
      setStatLabelsError(err.message || 'No se pudieron guardar los nombres de las estadísticas')
    } finally {
      setSavingStatLabels(false)
    }
  }

  // --- Calendario por temporada ---
  const [selectedSeasonId, setSelectedSeasonId] = useState(activeSeason?.id || seasons[0]?.id || '')
  const selectedSeason = seasons.find(s => String(s.id) === String(selectedSeasonId)) || activeSeason

  const [startHour, setStartHour] = useState(selectedSeason?.start_hour ?? DEFAULT_CALENDAR_CONFIG.startHour)
  const [endHour, setEndHour] = useState(selectedSeason?.end_hour ?? DEFAULT_CALENDAR_CONFIG.endHour)
  const [stepMinutes, setStepMinutes] = useState(selectedSeason?.step_minutes ?? DEFAULT_CALENDAR_CONFIG.stepMinutes)
  const [matchDurationMinutes, setMatchDurationMinutes] = useState(
    selectedSeason?.match_duration_minutes ?? DEFAULT_CALENDAR_CONFIG.matchDurationMinutes
  )
  const [savingCalendar, setSavingCalendar] = useState(false)
  const [calendarError, setCalendarError] = useState('')
  const [calendarSaved, setCalendarSaved] = useState(false)

  function handleSeasonChange(seasonId) {
    setSelectedSeasonId(seasonId)
    const found = seasons.find(s => String(s.id) === String(seasonId))
    setStartHour(found?.start_hour ?? DEFAULT_CALENDAR_CONFIG.startHour)
    setEndHour(found?.end_hour ?? DEFAULT_CALENDAR_CONFIG.endHour)
    setStepMinutes(found?.step_minutes ?? DEFAULT_CALENDAR_CONFIG.stepMinutes)
    setMatchDurationMinutes(found?.match_duration_minutes ?? DEFAULT_CALENDAR_CONFIG.matchDurationMinutes)
    setCalendarSaved(false)
  }

  async function handleSaveCalendar(e) {
    e.preventDefault()

    if (!selectedSeasonId) {
      setCalendarError('Selecciona una temporada')
      return
    }

    if (Number(startHour) >= Number(endHour)) {
      setCalendarError('La hora de inicio debe ser menor a la hora de fin')
      return
    }

    try {
      setSavingCalendar(true)
      setCalendarError('')
      setCalendarSaved(false)

      await updateSeasonCalendarConfig(selectedSeasonId, {
        startHour, endHour, stepMinutes, matchDurationMinutes
      })

      setCalendarSaved(true)
    } catch (err) {
      console.error(err)
      setCalendarError(err.message || 'No se pudo guardar la configuración del calendario')
    } finally {
      setSavingCalendar(false)
    }
  }

  // --- Criterios de desempate de la tabla de posiciones ---
  const [tiebreakerConfig, setTiebreakerConfig] = useState(
    league?.tiebreaker_config?.length ? league.tiebreaker_config : DEFAULT_TIEBREAKER_CONFIG
  )
  const [savingTiebreaker, setSavingTiebreaker] = useState(false)
  const [tiebreakerError, setTiebreakerError] = useState('')
  const [tiebreakerSaved, setTiebreakerSaved] = useState(false)

  useEffect(() => {
    setTiebreakerConfig(league?.tiebreaker_config?.length ? league.tiebreaker_config : DEFAULT_TIEBREAKER_CONFIG)
  }, [league?.id])

  function handleMoveTiebreaker(index, direction) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= tiebreakerConfig.length) return

    const reordered = [...tiebreakerConfig]
    ;[reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]]
    setTiebreakerConfig(reordered)
    setTiebreakerSaved(false)
  }

  function handleToggleTiebreaker(key) {
    setTiebreakerConfig(prev => prev.map(c => c.key === key ? { ...c, enabled: !c.enabled } : c))
    setTiebreakerSaved(false)
  }

  async function handleSaveTiebreaker() {
    try {
      setSavingTiebreaker(true)
      setTiebreakerError('')
      setTiebreakerSaved(false)

      await updateLeagueTiebreakerConfig(league.id, tiebreakerConfig)
      await refreshLeague()

      setTiebreakerSaved(true)
    } catch (err) {
      console.error(err)
      setTiebreakerError(err.message || 'No se pudo guardar el orden de criterios de desempate')
    } finally {
      setSavingTiebreaker(false)
    }
  }

  // --- Módulos de la página de Inicio ---
  const [homeModulesConfig, setHomeModulesConfig] = useState(
    reconcileHomeModulesConfig(league?.home_modules_config?.length ? league.home_modules_config : getDefaultHomeModulesConfig(league?.format))
  )
  const [savingHomeModules, setSavingHomeModules] = useState(false)
  const [homeModulesError, setHomeModulesError] = useState('')
  const [homeModulesSaved, setHomeModulesSaved] = useState(false)

  useEffect(() => {
    setHomeModulesConfig(reconcileHomeModulesConfig(league?.home_modules_config?.length ? league.home_modules_config : getDefaultHomeModulesConfig(league?.format)))
  }, [league?.id, league?.format])

  function handleMoveHomeModule(index, direction) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= homeModulesConfig.length) return

    const reordered = [...homeModulesConfig]
    ;[reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]]
    setHomeModulesConfig(reordered)
    setHomeModulesSaved(false)
  }

  function handleToggleHomeModule(key) {
    const enabledCount = homeModulesConfig.filter(m => m.enabled).length
    const current = homeModulesConfig.find(m => m.key === key)

    if (current.enabled && enabledCount <= 1) {
      setHomeModulesError('Debe quedar al menos un módulo activo.')
      return
    }

    setHomeModulesError('')
    setHomeModulesConfig(prev => prev.map(m => m.key === key ? { ...m, enabled: !m.enabled } : m))
    setHomeModulesSaved(false)
  }

  async function handleSaveHomeModules() {
    try {
      setSavingHomeModules(true)
      setHomeModulesError('')
      setHomeModulesSaved(false)

      await updateLeagueHomeModulesConfig(league.id, homeModulesConfig)
      await refreshLeague()

      setHomeModulesSaved(true)
    } catch (err) {
      console.error(err)
      setHomeModulesError(err.message || 'No se pudo guardar los módulos del Inicio')
    } finally {
      setSavingHomeModules(false)
    }
  }

  const tabs = [
    { key: 'general', label: 'General' },
    ...(isFullAdmin ? [{ key: 'identidad', label: 'Identidad' }] : []),
    { key: 'inicio', label: 'Inicio' },
    { key: 'estadisticas', label: 'Estadísticas' },
    ...(isSuperAdmin ? [{ key: 'plataforma', label: 'Plataforma' }] : [])
  ]

  const saved = <span className="cfg-saved" role="status">✓ Guardado</span>

  return (
    <div className="app-layout">
      <main className="config-manager-container">
        <AdminPageHeader eyebrow={league?.name} title="Configuración" />

        <nav className="cfg-tabs" aria-label="Secciones">
          {tabs.map(t => (
            <button
              key={t.key}
              type="button"
              className={tab === t.key ? 'is-on' : ''}
              aria-current={tab === t.key ? 'page' : undefined}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === 'identidad' && isFullAdmin && league && <LeagueIdentityEditor key={league.id} />}

        {tab === 'general' && (
          <div className="adm-split" key="general">
            <section className="adm-main">
              <SectionHeader
                title="Criterios de desempate"
                action={<span className="cfg-count">{tiebreakerConfig.filter(c => c.enabled).length} activos</span>}
              />
              <p className="cfg-help">Si dos equipos empatan en la tabla, se comparan en este orden hasta que alguno los separe.</p>
              <ol className="cfg-list">
                {tiebreakerConfig.map((criterion, index) => {
                  const label = TIEBREAKER_LABELS[criterion.key] || criterion.key
                  return (
                    <li key={criterion.key} className={`cfg-row ${criterion.enabled ? '' : 'is-off'}`} style={{ '--i': index } as CSSProperties}>
                      <span className="cfg-num">{String(index + 1).padStart(2, '0')}</span>
                      <span className="cfg-row-text"><b>{label}</b></span>
                      <button type="button" className="cfg-mv" disabled={index === 0} onClick={() => handleMoveTiebreaker(index, -1)} aria-label={`Subir ${label}`}>↑</button>
                      <button type="button" className="cfg-mv" disabled={index === tiebreakerConfig.length - 1} onClick={() => handleMoveTiebreaker(index, 1)} aria-label={`Bajar ${label}`}>↓</button>
                      <Toggle checked={criterion.enabled} onChange={() => handleToggleTiebreaker(criterion.key)} ariaLabel={`Usar ${label}`} />
                    </li>
                  )
                })}
              </ol>
              {tiebreakerError && <p className="modal-error">{tiebreakerError}</p>}
              <div className="cfg-actions">
                {tiebreakerSaved && saved}
                <Button disabled={savingTiebreaker} onClick={handleSaveTiebreaker}>{savingTiebreaker ? 'Guardando…' : 'Guardar criterios'}</Button>
              </div>
            </section>

            <section className="adm-side">
              <SectionHeader as="h3" title="Horarios del calendario" />
              <p className="cfg-help">Rango de horas y duración de los partidos en el calendario. Es propio de cada temporada.</p>
              <form className="cfg-form" onSubmit={handleSaveCalendar}>
                <Field as="select" label="Temporada" value={selectedSeasonId} onChange={e => handleSeasonChange(e.target.value)}>
                  {seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Field>
                <div className="cfg-grid-2">
                  <Field label="Hora de inicio" type="number" min="0" max="23" value={startHour} onChange={e => setStartHour(e.target.value)} />
                  <Field label="Hora de fin" type="number" min="1" max="24" value={endHour} onChange={e => setEndHour(e.target.value)} />
                  <Field label="Intervalo (min)" type="number" min="5" step="5" value={stepMinutes} onChange={e => setStepMinutes(e.target.value)} />
                  <Field label="Duración (min)" type="number" min="5" step="5" value={matchDurationMinutes} onChange={e => setMatchDurationMinutes(e.target.value)} />
                </div>
                {calendarError && <p className="modal-error">{calendarError}</p>}
                <div className="cfg-actions">
                  {calendarSaved && saved}
                  <Button type="submit" disabled={savingCalendar || !selectedSeasonId}>{savingCalendar ? 'Guardando…' : 'Guardar horarios'}</Button>
                </div>
              </form>
            </section>
          </div>
        )}

        {tab === 'inicio' && (
          <div className="adm-split" key="inicio">
            <section className="adm-main">
              <SectionHeader
                title="Módulos de inicio"
                action={<span className="cfg-count">{homeModulesConfig.filter(m => m.enabled).length} visibles</span>}
              />
              <p className="cfg-help">Ordena y activa lo que ve el público en la portada. Siempre debe quedar al menos uno.</p>
              <ol className="cfg-list">
                {homeModulesConfig.map((mod, index) => {
                  const label = HOME_MODULE_LABELS[mod.key] || mod.key
                  const size = HOME_MODULE_SIZES[mod.key]
                  return (
                    <li key={mod.key} className={`cfg-row ${mod.enabled ? '' : 'is-off'}`} style={{ '--i': index } as CSSProperties}>
                      <span className="cfg-num">{String(index + 1).padStart(2, '0')}</span>
                      <span className="cfg-row-text">
                        <b>{label}</b>
                        <span>{size === 'full' ? 'Franja completa' : size === 'main' ? 'Bloque principal' : 'Barra lateral'}</span>
                      </span>
                      <button type="button" className="cfg-mv" disabled={index === 0} onClick={() => handleMoveHomeModule(index, -1)} aria-label={`Subir ${label}`}>↑</button>
                      <button type="button" className="cfg-mv" disabled={index === homeModulesConfig.length - 1} onClick={() => handleMoveHomeModule(index, 1)} aria-label={`Bajar ${label}`}>↓</button>
                      <Toggle checked={mod.enabled} onChange={() => handleToggleHomeModule(mod.key)} ariaLabel={`Mostrar ${label}`} />
                    </li>
                  )
                })}
              </ol>
              {homeModulesError && <p className="modal-error">{homeModulesError}</p>}
              <div className="cfg-actions">
                {homeModulesSaved && saved}
                <Button disabled={savingHomeModules} onClick={handleSaveHomeModules}>{savingHomeModules ? 'Guardando…' : 'Guardar módulos'}</Button>
              </div>
            </section>

            {isFullAdmin && (
              <section className="adm-side">
                <SectionHeader as="h3" title="Carrusel de fotos" />
                <p className="cfg-help">Fotos destacadas en la portada (inscripciones, anuncios). Si no hay, la sección no se muestra.</p>
                <label className="cfg-upload">
                  <input type="file" accept="image/png,image/jpeg" multiple disabled={uploadingHero} onChange={handleHeroFilesSelected} />
                  <span>{uploadingHero ? 'Subiendo…' : '+ Agregar fotos'}</span>
                </label>
                {heroError && <p className="modal-error">{heroError}</p>}
                {heroImages.length > 0 && (
                  <div className="hero-image-thumb-grid">
                    {heroImages.map((img, i) => (
                      <div className="hero-image-thumb" key={img.id} style={{ '--i': i } as CSSProperties}>
                        <img src={img.image_url} alt="" />
                        <button
                          type="button"
                          className="hero-image-thumb-delete"
                          disabled={deletingHeroId === img.id}
                          onClick={() => handleDeleteHeroImage(img.id)}
                          aria-label="Eliminar foto"
                        >
                          {deletingHeroId === img.id ? '…' : '✕'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {tab === 'estadisticas' && (
          <section className="cfg-section" key="estadisticas">
            <SectionHeader title="Nombres de estadísticas" />
            <p className="cfg-help">Cómo se llama cada estadística en toda la app: Inicio, Estadísticas, perfiles y captura de resultados.</p>
            <form onSubmit={handleSaveStatLabels}>
              <div className="cfg-grid-auto">
                {STAT_KEYS.map(key => (
                  <Field
                    key={key}
                    label={DEFAULT_STAT_LABELS[key]}
                    value={statLabels[key]}
                    placeholder={DEFAULT_STAT_LABELS[key]}
                    onChange={e => handleStatLabelChange(key, e.target.value)}
                  />
                ))}
              </div>
              {statLabelsError && <p className="modal-error">{statLabelsError}</p>}
              <div className="cfg-actions">
                {statLabelsSaved && saved}
                <Button type="submit" disabled={savingStatLabels}>{savingStatLabels ? 'Guardando…' : 'Guardar nombres'}</Button>
              </div>
            </form>
          </section>
        )}

        {tab === 'plataforma' && isSuperAdmin && (
          <div className="adm-split" key="plataforma">
            <section className="adm-main">
              <SectionHeader title="Notas de versión" eyebrow="Solo SuperAdmin · global" />
              <p className="cfg-help">Este texto lo ve cualquier admin de cualquier liga en su Panel.</p>
              <form onSubmit={handleSaveReleaseNotes}>
                <Field
                  as="textarea"
                  label="Texto para los admins"
                  rows={5}
                  value={releaseNotes}
                  placeholder="Ej. Novedades de esta versión, avisos generales..."
                  onChange={e => { setReleaseNotes(e.target.value); setReleaseNotesSaved(false) }}
                />
                {releaseNotesError && <p className="modal-error">{releaseNotesError}</p>}
                <div className="cfg-actions">
                  {releaseNotesSaved && saved}
                  <Button type="submit" disabled={savingReleaseNotes}>{savingReleaseNotes ? 'Guardando…' : 'Guardar notas'}</Button>
                </div>
              </form>
            </section>

            <section className="adm-side">
              <SectionHeader as="h3" title="Membresía de la liga" eyebrow="Solo SuperAdmin" />
              <form className="cfg-form" onSubmit={handleSaveMembership}>
                <Field
                  label="Vigente hasta"
                  type="date"
                  value={membershipDate || ''}
                  onChange={e => { setMembershipDate(e.target.value); setMembershipSaved(false) }}
                />
                {membershipError && <p className="modal-error">{membershipError}</p>}
                <div className="cfg-actions">
                  {membershipSaved && saved}
                  <Button type="submit" disabled={savingMembership}>{savingMembership ? 'Guardando…' : 'Guardar fecha'}</Button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

export default ConfigManager
