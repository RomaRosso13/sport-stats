import { useEffect, useMemo, useState } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useCategory } from '../../context/CategoryContext'
import { useConfirm } from '../../context/ConfirmContext'
import { useUndo } from '../../context/UndoContext'
import { reinsert } from '../../utils/undoQueue'

import BranchManagerCard from '../../components/Admin/BranchManagerCard'
import BranchFormModal from '../../components/Admin/BranchFormModal'
import FieldFormModal from '../../components/Admin/FieldFormModal'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import { Button, SectionHeader } from '../../components/ui'

import { getBranchesWithFieldsByLeagueId, deleteBranch } from '../../services/branch.service.js'
import { deleteField } from '../../services/field.service.js'
import { getMatchDaysByCategoryIds } from '../../services/matchday.service'
import { getMatchesByMatchDayIds } from '../../services/match.service'
import { groupMatchdaysByDate } from '../../utils/groupMatchdaysByDate'
import { jornadaState } from '../../utils/jornadaStatus'

import './VenueManager.css'

type UsageMatch = {
  branch_id: number
  field_id: number
  hour?: string | null
  local_team?: { name: string }
  visit_team?: { name: string }
}

function VenueManager() {
  const { league } = useLeague()
  const confirm = useConfirm()
  const undo = useUndo()

  const [branches, setBranches] = useState([])
  const [loadingBranches, setLoadingBranches] = useState(true)
  const [selectedBranchId, setSelectedBranchId] = useState(null)

  const [editingBranch, setEditingBranch] = useState(null)
  const [showBranchModal, setShowBranchModal] = useState(false)

  const [editingField, setEditingField] = useState(null)
  const [showFieldModal, setShowFieldModal] = useState(false)

  // Jornada actual (la primera con partidos sin resultado) para la tabla
  // de uso de canchas.
  const { categories } = useCategory()
  const [jornada, setJornada] = useState<{ name: string; matches: UsageMatch[] } | null>(null)
  const categoryIdsKey = (categories || []).map(c => c.id).join(',')

  useEffect(() => {
    if (!categories?.length) { setJornada(null); return }
    let cancelled = false
    async function loadJornada() {
      try {
        const mds = await getMatchDaysByCategoryIds(categories.map(c => c.id))
        const matches = mds?.length ? await getMatchesByMatchDayIds(mds.map(md => md.id)) : []
        const byMatchday = {}
        ;(matches || []).forEach(m => { (byMatchday[m.matchday_id] ||= []).push(m) })
        const jornadas = groupMatchdaysByDate(mds || []).map(j => {
          const list = (Object.values(j.matchdaysByCategory) as { id: number }[]).flatMap(md => byMatchday[md.id] || [])
          return { name: j.name, matches: list, state: jornadaState(list, j.date) }
        })
        const current = jornadas.find(j => j.state === 'EN CURSO' || j.state === 'PROGRAMADA')
          || [...jornadas].reverse().find(j => j.matches.length > 0)
        if (!cancelled) setJornada(current ? { name: current.name, matches: current.matches } : null)
      } catch (err) {
        console.error(err)
      }
    }
    loadJornada()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryIdsKey])

  useEffect(() => {
    if (!league) return

    async function loadBranches() {
      try {
        setLoadingBranches(true)
        const branchesData = await getBranchesWithFieldsByLeagueId(league.id)
        setBranches(branchesData || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingBranches(false)
      }
    }

    loadBranches()
  }, [league?.id])

  const selectedBranch = branches.find(b => b.id === selectedBranchId)
  const fieldCount = branches.reduce((sum, b) => sum + (b.Field || []).length, 0)

  // Canchas × horarios de la sede abierta (o de la primera con partidos).
  const usage = useMemo(() => {
    if (!jornada) return null
    const branch = selectedBranch
      || branches.find(b => jornada.matches.some(m => m.branch_id === b.id))
    if (!branch) return null
    const matches = jornada.matches.filter(m => m.branch_id === branch.id)
    const hours = [...new Set(matches.map(m => (m.hour || '').slice(0, 5)).filter(Boolean))].sort()
    if (!hours.length) return { branch, hours, rows: [] }
    const rows = (branch.Field || []).map(field => ({
      field,
      cells: hours.map(h => matches.find(m => m.field_id === field.id && (m.hour || '').slice(0, 5) === h) || null)
    }))
    return { branch, hours, rows }
  }, [jornada, branches, selectedBranch])

  function handleBranchSaved(savedBranch) {
    setBranches(prev => {
      const exists = prev.some(b => b.id === savedBranch.id)
      if (exists) {
        return prev.map(b => b.id === savedBranch.id ? { ...b, ...savedBranch } : b)
      }
      return [...prev, { ...savedBranch, Field: [] }]
    })
    setSelectedBranchId(savedBranch.id)
  }

  function handleFieldSaved(savedField) {
    setBranches(prev => prev.map(b => {
      if (b.id !== selectedBranchId) return b

      const fields = b.Field || []
      const exists = fields.some(f => f.id === savedField.id)

      return {
        ...b,
        Field: exists
          ? fields.map(f => f.id === savedField.id ? savedField : f)
          : [...fields, savedField]
      }
    }))
  }

  async function handleDeleteBranch(branch) {
    // La sede se lleva sus canchas: se sigue preguntando y además se puede deshacer.
    const count = (branch.Field || []).length
    const ok = await confirm({
      title: `¿Eliminar la sede ${branch.name}?`,
      message: count ? `También se eliminan sus ${count} cancha${count === 1 ? '' : 's'}. Tendrás 10 segundos para deshacerlo.` : 'Tendrás 10 segundos para deshacerlo.',
      confirmLabel: 'Eliminar',
      danger: true
    })
    if (!ok) return

    const index = branches.findIndex(b => b.id === branch.id)
    undo.remove({
      title: 'Sede eliminada',
      detail: count ? `${branch.name} · con sus ${count} cancha${count === 1 ? '' : 's'}` : branch.name,
      seconds: 10,
      doneTitle: `Listo, ${branch.name} está de vuelta`,
      hide: () => {
        setBranches(prev => prev.filter(b => b.id !== branch.id))
        setSelectedBranchId(prev => (prev === branch.id ? null : prev))
      },
      restore: () => setBranches(prev => reinsert(prev, branch, index)),
      commit: () => deleteBranch(branch.id),
      failMessage: 'No se pudo eliminar la sede'
    })
  }

  function handleDeleteField(field) {
    // B11: sin pregunta; se borra cuando se acaba la cuenta del aviso.
    const branchId = selectedBranchId
    const branch = branches.find(b => b.id === branchId)
    const index = (branch?.Field || []).findIndex(f => f.id === field.id)
    const setFields = fn => setBranches(prev => prev.map(b => (b.id === branchId ? { ...b, Field: fn(b.Field || []) } : b)))
    undo.remove({
      title: 'Cancha eliminada',
      detail: [field.name, branch?.name].filter(Boolean).join(' · '),
      doneTitle: `Listo, ${field.name} está de vuelta`,
      hide: () => setFields(list => list.filter(f => f.id !== field.id)),
      restore: () => setFields(list => reinsert(list, field, index)),
      commit: () => deleteField(field.id),
      failMessage: 'No se pudo eliminar la cancha'
    })
  }

  return (
    <div className="app-layout">
      <main className="venue-manager-container">
        <AdminPageHeader showSeason={false}
          eyebrow={`${branches.length} sede${branches.length === 1 ? '' : 's'} · ${fieldCount} cancha${fieldCount === 1 ? '' : 's'}`}
          title="Sedes"
          actions={<Button variant="accent" onClick={() => { setEditingBranch(null); setShowBranchModal(true) }}>+ Nueva sede</Button>}
        />

        {!loadingBranches && branches.length === 0 ? (
          <p className="empty-state">Esta liga aún no tiene sedes</p>
        ) : (
          <div className="adm-list">
            {branches.map((branch, index) => (
              <BranchManagerCard
                key={branch.id}
                index={index}
                branch={branch}
                isOpen={selectedBranchId === branch.id}
                onToggle={b => setSelectedBranchId(prev => (prev === b.id ? null : b.id))}
                onEdit={b => { setEditingBranch(b); setShowBranchModal(true) }}
                onDelete={handleDeleteBranch}
                onAddField={b => { setSelectedBranchId(b.id); setEditingField(null); setShowFieldModal(true) }}
                onEditField={f => { setEditingField(f); setShowFieldModal(true) }}
                onDeleteField={handleDeleteField}
              />
            ))}
          </div>
        )}

        {usage && (
          <section className="venue-usage">
            <SectionHeader title={`Uso de canchas · ${jornada?.name}`} eyebrow={usage.branch.name} />
            {usage.hours.length === 0 ? (
              <p className="empty-state">Esta sede no tiene partidos en la jornada.</p>
            ) : (
              <div className="venue-usage-scroll">
                <table className="venue-usage-table">
                  <thead>
                    <tr>
                      <th scope="col">Cancha</th>
                      {usage.hours.map(h => <th key={h} scope="col">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {usage.rows.map(({ field, cells }) => (
                      <tr key={field.id}>
                        <th scope="row">{field.name}</th>
                        {cells.map((m, i) => (
                          <td key={i} className={m ? '' : 'is-free'}>
                            {m ? `${m.local_team?.name} – ${m.visit_team?.name}` : 'Libre'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {showBranchModal && (
        <BranchFormModal
          leagueId={league?.id}
          branch={editingBranch}
          onClose={() => setShowBranchModal(false)}
          onSaved={handleBranchSaved}
        />
      )}

      {showFieldModal && selectedBranch && (
        <FieldFormModal
          branchId={selectedBranch.id}
          field={editingField}
          onClose={() => setShowFieldModal(false)}
          onSaved={handleFieldSaved}
        />
      )}
    </div>
  )
}

export default VenueManager
