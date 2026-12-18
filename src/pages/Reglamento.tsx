import { useEffect, useState } from 'react'

import Loader from '../components/common/Loader'
import CategorySwitcher from '../components/filters/CategorySwitcher'
import { Button } from '../components/ui'
import DocumentLinkCard from '../components/common/DocumentLinkCard'
import DocumentUploadModal from '../components/Admin/DocumentUploadModal'

import { useLeague } from '../context/LeagueContext'
import { useLeagueMembership } from '../hooks/useLeagueMembership'

import { getDocumentsByLeagueId } from '../services/document.service.js'

import './Reglamento.css'

function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
}

function Reglamento() {
  const { league } = useLeague()
  const { isFullAdmin } = useLeagueMembership()

  const [documents, setDocuments] = useState([])
  const [loadingDocuments, setLoadingDocuments] = useState(true)
  const [showUploadModal, setShowUploadModal] = useState(false)

  useEffect(() => {
    if (!league) return

    async function loadDocuments() {
      try {
        setLoadingDocuments(true)
        const data = await getDocumentsByLeagueId(league.id)
        setDocuments(data || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingDocuments(false)
      }
    }

    loadDocuments()
  }, [league?.id])

  function handleDocumentSaved(saved) {
    setDocuments(prev => [saved, ...prev])
  }

  const isDataLoading = !league || loadingDocuments

  return (
    <div className="app-layout">
      <Loader show={isDataLoading} label="Cargando..." />
      <main className="reglamento-container">
        <CategorySwitcher categories={[]} active={null} onChange={() => {}} title="Reglamento" eyebrow={league?.name} />
        <div className="doc-page-intro">
          <p>Documentos oficiales de la liga.</p>
          {isFullAdmin && (
            <Button variant="accent" size="sm" onClick={() => setShowUploadModal(true)}>
              + Subir PDF
            </Button>
          )}
        </div>

        {!loadingDocuments && documents.length === 0 ? (
          <p className="doc-page-empty">Aún no hay documentos de reglamento cargados</p>
        ) : (
          <div className="document-link-list">
            {documents.map(doc => (
              <DocumentLinkCard
                key={doc.id}
                title={doc.name}
                dateLabel={`Subido el ${formatDate(doc.created_at)}`}
                previewUrl={doc.file_url}
                actions={(
                  <>
                    <a href={doc.file_url} target="_blank" rel="noreferrer">
                      Abrir
                    </a>
                    <a href={doc.file_url} download={`${doc.name}.pdf`}>
                      Descargar
                    </a>
                  </>
                )}
              />
            ))}
          </div>
        )}
      </main>

      {showUploadModal && (
        <DocumentUploadModal
          leagueId={league?.id}
          onClose={() => setShowUploadModal(false)}
          onSaved={handleDocumentSaved}
        />
      )}
    </div>
  )
}

export default Reglamento
