import { useEffect, useState } from 'react'

import { useLeague } from '../context/LeagueContext'
import { useSeason } from '../context/SeasonContext'
import { useCategory } from '../context/CategoryContext'
import { useLeagueMembership } from '../hooks/useLeagueMembership'
import { useUndo } from '../context/UndoContext'
import { reinsert } from '../utils/undoQueue'

import Loader from '../components/common/Loader'
import CategorySwitcher from '../components/filters/CategorySwitcher'
import DocumentLinkCard from '../components/common/DocumentLinkCard'
import JornadaLinkModal from '../components/Admin/JornadaLinkModal'

import { getMatchDaysByCategoryIds } from '../services/matchday.service'
import { getJornadaLinksBySeasonId, deleteJornadaLink } from '../services/jornada_link.service.js'
import { getGoogleDriveEmbedUrl } from '../utils/googleDriveEmbed'

import './PhotoManager.css'

function PhotoManager() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { categories } = useCategory()
  const { isFullAdmin, isPhotographer } = useLeagueMembership()
  const canManage = isFullAdmin || isPhotographer
  const undo = useUndo()

  const [jornadas, setJornadas] = useState([])
  const [links, setLinks] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeJornada, setActiveJornada] = useState(null)

  useEffect(() => {
    if (!season || !categories || categories.length === 0) {
      setJornadas([])
      setLinks([])
      setLoading(false)
      return
    }

    async function loadData() {
      try {
        setLoading(true)

        const categoryIds = categories.map(cat => cat.id)
        const [matchdaysData, linksData] = await Promise.all([
          getMatchDaysByCategoryIds(categoryIds),
          getJornadaLinksBySeasonId(season.id)
        ])

        // Una jornada es compartida por todas las categorías: se agrupa por
        // fecha, igual que en el calendario público.
        const byDate = new Map()
        ;(matchdaysData || []).forEach(md => {
          if (!byDate.has(md.date)) {
            byDate.set(md.date, { date: md.date, names: new Set() })
          }
          byDate.get(md.date).names.add(md.name)
        })

        const days = Array.from(byDate.values())
          .map(day => ({ ...day, name: [...day.names].join(' · ') }))
          .sort((a, b) => a.date.localeCompare(b.date))

        setJornadas(days)
        setLinks(linksData || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [season?.id, categories])

  function handleLinkSaved(saved) {
    setLinks(prev => {
      const exists = prev.some(l => l.id === saved.id)
      return exists ? prev.map(l => l.id === saved.id ? saved : l) : [...prev, saved]
    })
    setActiveJornada(null)
  }

  function handleDeleteLink(link) {
    // B11: sin pregunta; se quita cuando se acaba la cuenta del aviso.
    const index = links.findIndex(l => l.id === link.id)
    undo.remove({
      title: 'Enlace de fotos quitado',
      detail: link.url ? String(link.url).replace(/^https?:\/\//, '') : undefined,
      doneTitle: 'Listo, el enlace está de vuelta',
      hide: () => setLinks(prev => prev.filter(l => l.id !== link.id)),
      restore: () => setLinks(prev => reinsert(prev, link, index)),
      commit: () => deleteJornadaLink(link.id),
      failMessage: 'No se pudo quitar el enlace'
    })
  }

  function formatJornadaDate(dateStr) {
    if (!dateStr) return ''
    const date = new Date(`${dateStr}T00:00:00`)
    const formatted = date.toLocaleDateString('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    })
    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  }

  const isDataLoading = !league || loading

  return (
    <div className="app-layout">
      <Loader show={isDataLoading} label="Cargando..." />
      <main className="photo-manager-container">
        <CategorySwitcher categories={[]} active={null} onChange={() => {}} title="Fotos" eyebrow={season?.name || league?.name} />
        <div className="doc-page-intro">
          <p>Las fotos de cada jornada.</p>
        </div>

        {!loading && jornadas.length === 0 ? (
          <p className="doc-page-empty">Aún no hay jornadas programadas</p>
        ) : (
          <div className="document-link-list">
            {jornadas.map((jornada, index) => {
              const link = links.find(l => l.date === jornada.date)
              const embedUrl = getGoogleDriveEmbedUrl(link?.url)
              const noPreviewMessage = link && !embedUrl
                ? 'No se puede previsualizar este enlace aquí — usa "Abrir enlace".'
                : !link && !canManage
                  ? 'Aún no hay fotos de esta jornada.'
                  : null

              return (
                <DocumentLinkCard
                  key={jornada.date}
                  index={index}
                  title={jornada.name}
                  dateLabel={formatJornadaDate(jornada.date)}
                  previewUrl={embedUrl}
                  emptyPreviewMessage={noPreviewMessage}
                  compactPreview
                  actions={(
                    <>
                      {link && (
                        <a href={link.url} target="_blank" rel="noreferrer">
                          Abrir enlace
                        </a>
                      )}
                      {canManage && (
                        <button type="button" onClick={() => setActiveJornada(jornada)}>
                          {link ? 'Editar enlace' : 'Agregar enlace'}
                        </button>
                      )}
                      {canManage && link && (
                        <button type="button" className="remove-link-btn" onClick={() => handleDeleteLink(link)}>
                          Quitar
                        </button>
                      )}
                    </>
                  )}
                />
              )
            })}
          </div>
        )}
      </main>

      {activeJornada && (
        <JornadaLinkModal
          seasonId={season?.id}
          jornada={activeJornada}
          existingUrl={links.find(l => l.date === activeJornada.date)?.url}
          onClose={() => setActiveJornada(null)}
          onSaved={handleLinkSaved}
        />
      )}
    </div>
  )
}

export default PhotoManager
