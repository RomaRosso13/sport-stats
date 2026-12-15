import { useEffect, useState } from 'react'
import './MatchdayCreator.css'
import MatchdayCreatorHeader from '../../components/Admin/MatchdayCreatorHeader'
import MatchdayMatchesEditor from '../../components/Admin/MatchdayMatchesEditor'
import Loader from '../../components/common/Loader'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button } from '../../components/ui'

import { createMatches } from '../../services/match.service.js'
import { useToast } from '../../context/ToastContext'


function MatchDayCreator () {
  const toast = useToast()
  const [selectedMatchday, setSelectedMatchday] = useState(null)
  const [matches, setMatches] = useState([])
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)

  const hasMatchday = !!selectedMatchday && selectedMatchday.id !== 'new'
  const canSave = hasMatchday && matches.length > 0

  useEffect(() => {
    if (!saveSuccess) return
    const timeout = setTimeout(() => setSaveSuccess(false), 4000)
    return () => clearTimeout(timeout)
  }, [saveSuccess])

  async function handleCreate () {
    if (!canSave) return

    try {
      setSaving(true)

      const matchesResponse = await createMatches(matches)

      console.log('Creados', matchesResponse)
      setMatches([])
      setSaveSuccess(true)
      setReloadToken(prev => prev + 1)

    } catch (error) {
      console.error('Supabase error:', error.message)
      toast.error('Error al guardar los cambios')
    } finally {
      setSaving(false)
    }
  }

  function getSaveHint () {
    if (!hasMatchday) return 'Selecciona o crea una jornada para poder guardar'
    if (!matches.length) return 'Agrega al menos un partido para poder guardar'
    return ''
  }

  return (
    <div className='app-layout'>
      <Loader show={saving} label="Cargando..." />
      <main className="matchday-creator-container">

      <AdminPageHeader
        eyebrow={hasMatchday ? selectedMatchday.name : 'Nueva jornada'}
        title="Crear jornada"
      />

      <MatchdayCreatorHeader selectedMatchday={selectedMatchday} setSelectedMatchday={setSelectedMatchday} />
      <MatchdayMatchesEditor matchday={selectedMatchday} matches={matches} setMatches={setMatches} reloadToken={reloadToken}/>

      <div className="save-action" role="region" aria-label="Guardar partidos">
        {saveSuccess && <span className="save-success">✓ Calendario publicado</span>}
        {!canSave && !saveSuccess && <span className="save-hint">{getSaveHint()}</span>}
        <Button
          variant="accent"
          onClick={handleCreate}
          disabled={!canSave || saving}
        >
          {saving
            ? 'Publicando…'
            : matches.length > 0
              ? `Publicar ${matches.length} partido${matches.length === 1 ? '' : 's'}`
              : 'Publicar calendario'}
        </Button>
      </div>
      </main>
    </div>
  )
}

export default MatchDayCreator