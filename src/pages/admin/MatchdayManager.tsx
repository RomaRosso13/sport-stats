import { useEffect, useMemo, useState } from 'react'

import Loader from '../../components/common/Loader'
import JornadaCard from '../../components/Admin/JornadaCard'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button, Segmented } from '../../components/ui'
import EditJornadaModal from '../../components/Admin/EditJornadaModal'
import PostponeJornadaDialog from '../../components/Admin/PostponeJornadaDialog'

import { useLeague } from '../../context/LeagueContext'
import { useSeason } from '../../context/SeasonContext'
import { useCategory } from '../../context/CategoryContext'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { useUndo } from '../../context/UndoContext'

import { getMatchDaysByCategoryIds, reorderJornadas, deleteJornada } from '../../services/matchday.service.js'
import { getMatchesByMatchDayIds } from '../../services/match.service.js'
import { groupMatchdaysByDate } from '../../utils/groupMatchdaysByDate'
import { countResults, jornadaState } from '../../utils/jornadaStatus'

import './MatchdayManager.css'

const FILTERS = ['Todas', 'Abiertas', 'Cerradas', 'Borradores'] as const
type Filter = typeof FILTERS[number]

const FILTER_STATES: Record<Filter, string[] | null> = {
  Todas: null,
  Abiertas: ['EN CURSO', 'PROGRAMADA'],
  Cerradas: ['CERRADA'],
  Borradores: ['BORRADOR']
}

function MatchdayManager() {
  const { league } = useLeague()
  const { season } = useSeason()
  const { categories } = useCategory()
  const toast = useToast()
  const confirm = useConfirm()
  const undo = useUndo()

  const [matchdaysData, setMatchdaysData] = useState([])
  const [matchesByMatchdayId, setMatchesByMatchdayId] = useState({})
  const [filter, setFilter] = useState<Filter>('Todas')
  const [loading, setLoading] = useState(true)
  const [editingJornada, setEditingJornada] = useState(null)
  const [postponing, setPostponing] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  const categoryIdsKey = (categories || []).map(c => c.id).join(',')

  useEffect(() => {
    if (!categories || categories.length === 0) {
      setMatchdaysData([])
      setMatchesByMatchdayId({})
      setLoading(false)
      return
    }

    async function loadJornadas() {
      try {
        setLoading(true)

        const categoryIds = categories.map(c => c.id)
        const matchdays = await getMatchDaysByCategoryIds(categoryIds)
        setMatchdaysData(matchdays || [])

        const matchdayIds = (matchdays || []).map(md => md.id)
        const matches = matchdayIds.length ? await getMatchesByMatchDayIds(matchdayIds) : []

        const byMatchday = {}
        matches.forEach(m => {
          (byMatchday[m.matchday_id] ||= []).push(m)
        })
        setMatchesByMatchdayId(byMatchday)

      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    loadJornadas()
  }, [categoryIdsKey, reloadKey])

  const jornadas = useMemo(() => groupMatchdaysByDate(matchdaysData), [matchdaysData])

  function getMatches(jornada) {
    return (Object.values(jornada.matchdaysByCategory) as { id: number }[])
      .flatMap(md => matchesByMatchdayId[md.id] || [])
  }

  function getMatchCount(jornada) {
    return getMatches(jornada).length
  }

  function handleSaved(updatedJornada) {
    setMatchdaysData(prev => prev.map(md => {
      const belongsToJornada = (Object.values(updatedJornada.matchdaysByCategory) as any[]).some(m => m.id === md.id)
      return belongsToJornada ? { ...md, name: updatedJornada.name, date: updatedJornada.date } : md
    }))
    toast.success('Jornada actualizada')
  }

  async function handleMoveJornada(jornada, direction) {
    const currentIndex = jornadas.findIndex(j => j.id === jornada.id)
    const targetIndex = currentIndex + direction
    if (targetIndex < 0 || targetIndex >= jornadas.length) return

    const reordered = [...jornadas]
    ;[reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]]

    const orderedGroups = reordered.map(j => (Object.values(j.matchdaysByCategory) as any[]).map(md => md.id))
    const sortOrderByMatchdayId = {}
    orderedGroups.forEach((ids, index) => ids.forEach(id => { sortOrderByMatchdayId[id] = index }))

    const previous = matchdaysData
    setMatchdaysData(prev => prev.map(md => (
      md.id in sortOrderByMatchdayId ? { ...md, sort_order: sortOrderByMatchdayId[md.id] } : md
    )))

    try {
      await reorderJornadas(orderedGroups)
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo actualizar el orden de las jornadas')
      setMatchdaysData(previous)
    }
  }

  async function handleDeleteJornada(jornada) {
    const matchCount = getMatchCount(jornada)
    const matchdayIds = (Object.values(jornada.matchdaysByCategory) as any[]).map(md => md.id)

    const ok = await confirm({
      message: matchCount > 0
        ? `Esta jornada tiene ${matchCount} partido${matchCount === 1 ? '' : 's'} guardado${matchCount === 1 ? '' : 's'}: también se borrarán sus marcadores, estadísticas y asistencia. Tendrás 10 segundos para deshacerlo.`
        : 'Tendrás 10 segundos para deshacerlo.',
      confirmLabel: 'Eliminar',
      danger: true,
      hold: true,
      eyebrow: 'Jornadas',
      title: `¿Eliminar ${jornada.name}?`
    })
    if (!ok) return

    // B11: se borra hasta que se acaba la cuenta; Deshacer solo la regresa.
    const removed = matchdaysData.filter(md => matchdayIds.includes(md.id))
    undo.remove({
      title: `${jornada.name} eliminada`,
      detail: matchCount ? `Con sus ${matchCount} partido${matchCount === 1 ? '' : 's'}` : undefined,
      seconds: 10,
      doneTitle: `Listo, ${jornada.name} está de vuelta`,
      hide: () => setMatchdaysData(prev => prev.filter(md => !matchdayIds.includes(md.id))),
      restore: () => setMatchdaysData(prev => [...prev, ...removed.filter(r => !prev.some(md => md.id === r.id))]),
      commit: () => deleteJornada(matchdayIds),
      failMessage: 'No se pudo eliminar la jornada'
    })
  }

  const isLoading = !league || !season || loading

  const rows = jornadas.map((jornada, index) => {
    const list = getMatches(jornada)
    const { total, done } = countResults(list)
    return { jornada, index, total, done, state: jornadaState(list, jornada.date) }
  })
  const allowed = FILTER_STATES[filter]
  const visibleRows = allowed ? rows.filter(r => allowed.includes(r.state)) : rows

  return (
    <div className="app-layout">
      <Loader show={isLoading} label="Cargando..." />
      <main className="matchday-manager-container">
        <AdminPageHeader
          eyebrow={`${season?.name || 'Temporada'} · ${jornadas.length} jornada${jornadas.length === 1 ? '' : 's'}`}
          title="Jornadas"
          actions={
            <>
              <Segmented options={FILTERS} value={filter} onChange={setFilter} label="Filtrar jornadas" />
              <Button variant="accent" to={`/${league?.slug}/admin/crear`}>+ Crear jornada</Button>
            </>
          }
        />

        {jornadas.length === 0 ? (
          <p className="empty-state">
            Aún no hay jornadas — créalas desde "Crear jornada".
          </p>
        ) : (
          <div className="adm-list">
            {visibleRows.map(({ jornada, index, total, done, state }, i) => (
              <JornadaCard
                key={jornada.id}
                jornada={jornada}
                number={index + 1}
                total={total}
                done={done}
                state={state}
                to={`/${league?.slug}/admin/${state === 'BORRADOR' ? 'crear' : 'editar'}`}
                onEdit={setEditingJornada}
                onPostpone={getMatches(jornada).some(m => m.status === 'Pendiente') ? setPostponing : undefined}
                onDelete={handleDeleteJornada}
                onMoveUp={j => handleMoveJornada(j, -1)}
                onMoveDown={j => handleMoveJornada(j, 1)}
                canMoveUp={!allowed && index > 0}
                canMoveDown={!allowed && index < jornadas.length - 1}
                index={i}
              />
            ))}
            {visibleRows.length === 0 && <p className="empty-state">No hay jornadas con este filtro.</p>}
          </div>
        )}
      </main>
      {postponing && (
        <PostponeJornadaDialog
          jornada={postponing}
          jornadas={jornadas}
          matchesOf={getMatches}
          onClose={() => setPostponing(null)}
          onDone={message => { setPostponing(null); toast.success(message); setReloadKey(n => n + 1) }}
        />
      )}
      {editingJornada && (
        <EditJornadaModal
          jornada={editingJornada}
          hasMatches={getMatchCount(editingJornada) > 0}
          onClose={() => setEditingJornada(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}

export default MatchdayManager
