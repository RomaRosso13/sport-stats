import { useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useAuth } from '../../context/AuthContext'
import { useLeagueMembership } from '../../hooks/useLeagueMembership'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { useUndo } from '../../context/UndoContext'
import { reinsert } from '../../utils/undoQueue'

import AddUserModal from '../../components/Admin/AddUserModal'
import CreateUserModal from '../../components/Admin/CreateUserModal'
import CoachTeamsModal from '../../components/Admin/CoachTeamsModal'
import AdminPageHeader from '../../components/Admin/AdminPageHeader'
import RowMenu from '../../components/Admin/RowMenu'
import { Button, Field, SectionHeader, Segmented } from '../../components/ui'
import { useCategory } from '../../context/CategoryContext'

import {
  getLeagueMembers,
  updateLeagueMemberRole,
  findUserByEmail,
  addLeagueMember,
  getCoachAssignmentsByLeagueId
} from '../../services/league_user.service.js'
import { getTeamsByCategoryIds } from '../../services/team.service.js'
import { deleteUserFromLeague } from '../../services/create_user.service.js'

import { getRoleLabel } from '../../components/common/navConfig'
import './UserManager.css'

const ROLE_OPTIONS = ['Referi', 'Admin', 'SuperAdmin', 'Fotografo', 'Coach']

// Rediseño 2027 · Usuarios (maqueta "AdminUsuarios"): contadores por rol que
// filtran la lista, renglones con avatar del color del rol, su alcance y el
// menú "⋯"; al final, invitar rápido por correo.

const ROLE_FILTERS = [
  { key: 'Todos', label: 'Todos' },
  { key: 'Admin', label: 'Admins' },
  { key: 'Referi', label: 'Árbitros' },
  { key: 'Fotografo', label: 'Fotógrafos' },
  { key: 'Coach', label: 'Coaches' }
]

const QUICK_ROLES = ['Referi', 'Coach', 'Fotografo', 'Admin'] as const
type QuickRole = typeof QUICK_ROLES[number]

const ROLE_SCOPE = {
  SuperAdmin: 'Toda la liga',
  Admin: 'Toda la liga',
  Referi: 'Modo cancha: marcador, estadísticas y asistencia',
  Fotografo: 'Álbumes de fotos'
}

function initials(name, email) {
  const source = (name || email || '?').trim()
  const words = source.split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : source.slice(0, 2)).toUpperCase().replace('.', '')
}

// "Admin" incluye a los SuperAdmin en el filtro.
function matchesFilter(role, filter) {
  if (filter === 'Todos') return true
  if (filter === 'Admin') return role === 'Admin' || role === 'SuperAdmin'
  return role === filter
}

function UserManager() {
  const { league } = useLeague()
  const { user } = useAuth()
  const { role: viewerRole } = useLeagueMembership()
  const viewerIsSuperAdmin = viewerRole === 'SuperAdmin'
  const confirm = useConfirm()
  const toast = useToast()
  const undo = useUndo()

  const [members, setMembers] = useState([])
  const [loadingMembers, setLoadingMembers] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)
  const [editingTeamsMember, setEditingTeamsMember] = useState(null)
  const [filter, setFilter] = useState('Todos')
  const [coachTeams, setCoachTeams] = useState<Record<string, string[]>>({})
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<QuickRole>('Referi')
  const [inviting, setInviting] = useState(false)
  const [inviteMissing, setInviteMissing] = useState(false)
  const { categories } = useCategory()

  useEffect(() => {
    if (!league) return

    async function loadMembers() {
      try {
        setLoadingMembers(true)
        const data = await getLeagueMembers(league.id)
        setMembers(data || [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingMembers(false)
      }
    }

    loadMembers()
  }, [league?.id])

  // Equipos de cada coach (por id de usuario) para la columna de alcance.
  const categoryIdsKey = (categories || []).map(c => c.id).join(',')
  useEffect(() => {
    if (!league?.id) return
    let cancelled = false
    Promise.all([
      getCoachAssignmentsByLeagueId(league.id),
      categories?.length ? getTeamsByCategoryIds(categories.map(c => c.id)) : []
    ])
      .then(([assignments, teams]) => {
        if (cancelled) return
        const nameById = {}
        ;(teams || []).forEach(t => { nameById[t.id] = t.name })
        const byUser = {}
        ;(assignments || []).forEach(a => {
          if (!a.user?.id || !nameById[a.team_id]) return
          ;(byUser[a.user.id] ||= []).push(nameById[a.team_id])
        })
        setCoachTeams(byUser)
      })
      .catch(err => console.error(err))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league?.id, categoryIdsKey, editingTeamsMember])

  async function handleQuickInvite(e: FormEvent) {
    e.preventDefault()
    const email = inviteEmail.trim()
    if (!email) return
    try {
      setInviting(true)
      setInviteMissing(false)
      const found = await findUserByEmail(email, league.id)
      if (!found) { setInviteMissing(true); return }
      if (members.some(m => m.user?.id === found.id)) {
        toast.error('Esta persona ya pertenece a la liga')
        return
      }
      const saved = await addLeagueMember(league.id, found.id, inviteRole)
      handleMemberAdded(saved)
      setInviteEmail('')
      toast.success(`${found.name || found.email} se agregó como ${getRoleLabel(inviteRole).toLowerCase()}`)
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo agregar a la persona')
    } finally {
      setInviting(false)
    }
  }

  function handleMemberAdded(newMember) {
    setMembers(prev => [...prev, newMember])
  }

  function handleUserCreated({ user, membership }) {
    setMembers(prev => [...prev, {
      id: membership.id,
      role: membership.role,
      user: { id: user.id, name: user.name, email: user.email, auth_user_id: user.auth_user_id }
    }])
  }

  async function handleRoleChange(member, role) {
    try {
      setUpdatingId(member.id)
      await updateLeagueMemberRole(member.id, role)
      setMembers(prev => prev.map(m => m.id === member.id ? { ...m, role } : m))
      const before = member.role
      undo.done({
        title: `${member.user?.name || member.user?.email || 'Usuario'} actualizado`,
        icon: 'edit',
        detail: `Rol ${getRoleLabel(before)} → ${getRoleLabel(role)}`,
        doneTitle: 'Listo, el rol quedó como estaba',
        revert: async () => {
          await updateLeagueMemberRole(member.id, before)
          setMembers(prev => prev.map(m => m.id === member.id ? { ...m, role: before } : m))
        }
      })
    } catch (err) {
      console.error(err)
      toast.error('No se pudo actualizar el rol')
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleRemove(member) {
    const name = member.user?.name || member.user?.email
    const confirmed = await confirm({
      title: `¿Quitar a ${name} de la liga?`,
      message: 'Si no pertenece a ninguna otra liga, su cuenta se eliminará por completo (incluyendo su acceso para iniciar sesión). Tendrás 10 segundos para deshacerlo.',
      confirmLabel: 'Quitar',
      danger: true
    })
    if (!confirmed) return

    // B11: se quita hasta que se acaba la cuenta; Deshacer solo lo regresa.
    const index = members.findIndex(m => m.id === member.id)
    undo.remove({
      title: 'Usuario quitado de la liga',
      detail: name,
      seconds: 10,
      doneTitle: `Listo, ${name} sigue en la liga`,
      hide: () => setMembers(prev => prev.filter(m => m.id !== member.id)),
      restore: () => setMembers(prev => reinsert(prev, member, index)),
      commit: () => deleteUserFromLeague(member.id),
      failMessage: 'No se pudo quitar al usuario'
    })
  }

  const existingUserIds = members.map(m => m.user?.id).filter(Boolean)

  const visibleMembers = members.filter(m => matchesFilter(m.role, filter))

  return (
    <div className="app-layout">
      <main className="user-manager-container">
        <AdminPageHeader showSeason={false}
          eyebrow={`${league?.name || 'Liga'} · ${members.length} persona${members.length === 1 ? '' : 's'}`}
          title="Usuarios"
          actions={
            <>
              <Button variant="ghost" onClick={() => setShowAddModal(true)}>Agregar existente</Button>
              <Button variant="accent" onClick={() => setShowCreateModal(true)}>+ Crear usuario</Button>
            </>
          }
        />

        <div className="ur-filters" role="group" aria-label="Filtrar por rol">
          {ROLE_FILTERS.map(f => {
            const count = members.filter(m => matchesFilter(m.role, f.key)).length
            const on = filter === f.key
            return (
              <button
                key={f.key}
                type="button"
                className={`ur-filter role-${f.key.toLowerCase()} ${on ? 'is-on' : ''}`}
                aria-pressed={on}
                onClick={() => setFilter(f.key)}
              >
                <b>{count}</b>
                <span>{f.label}</span>
              </button>
            )
          })}
        </div>

        {!loadingMembers && visibleMembers.length === 0 ? (
          <p className="empty-state">{members.length === 0 ? 'Esta liga aún no tiene usuarios asignados' : 'Nadie con este rol todavía'}</p>
        ) : (
          <div className="ur-list">
            {visibleMembers.map((member, index) => {
              const isSelf = member.user?.auth_user_id === user?.id
              const isProtected = !isSelf && !viewerIsSuperAdmin && (member.role === 'Admin' || member.role === 'SuperAdmin')
              const isLocked = isSelf || isProtected
              const roleKey = (member.role || '').toLowerCase()
              const scope = member.role === 'Coach'
                ? (coachTeams[member.user?.id] || []).join(', ') || 'Sin equipos'
                : ROLE_SCOPE[member.role] || ''

              return (
                <div key={member.id} className={`ur role-${roleKey}`} style={{ '--i': Math.min(index, 16) } as CSSProperties}>
                  <span className="ur-avatar" aria-hidden="true">{initials(member.user?.name, member.user?.email)}</span>
                  <span className="ur-who">
                    <b>
                      {member.user?.name || 'Sin nombre'}
                      {isSelf && <span className="ur-tag">Tú</span>}
                      {isProtected && <span className="ur-tag" title="Solo un SuperAdmin puede modificar a otro Admin o SuperAdmin">Protegido</span>}
                    </b>
                    <span>{member.user?.email}</span>
                  </span>
                  <span className="ur-role">
                    <i aria-hidden="true" />
                    <select
                      aria-label={`Rol de ${member.user?.name || member.user?.email || 'usuario'}`}
                      value={member.role || ''}
                      disabled={isLocked || updatingId === member.id}
                      onChange={e => handleRoleChange(member, e.target.value)}
                    >
                      {ROLE_OPTIONS.filter(role => viewerIsSuperAdmin || role !== 'SuperAdmin' || role === member.role).map(role => <option key={role} value={role}>{getRoleLabel(role)}</option>)}
                    </select>
                  </span>
                  <span className="ur-scope">{scope}</span>
                  <RowMenu
                    label={`Opciones de ${member.user?.name || member.user?.email || 'usuario'}`}
                    items={[
                      ...(member.role === 'Coach' ? [{ label: 'Asignar equipos', onSelect: () => setEditingTeamsMember(member) }] : []),
                      { label: 'Quitar de la liga', danger: true, disabled: isLocked || updatingId === member.id, onSelect: () => handleRemove(member) }
                    ]}
                  />
                </div>
              )
            })}
          </div>
        )}

        <section className="ur-invite">
          <SectionHeader title="Invitar rápido" />
          <form className="ur-invite-form" onSubmit={handleQuickInvite}>
            <Field
              label="Correo"
              type="email"
              placeholder="persona@correo.com"
              value={inviteEmail}
              onChange={e => { setInviteEmail(e.target.value); setInviteMissing(false) }}
              required
            />
            <div className="ur-invite-role">
              <span className="ur-invite-label">Rol</span>
              <Segmented
                label="Rol"
                options={QUICK_ROLES.map(r => ({ value: r, label: getRoleLabel(r) }))}
                value={inviteRole}
                onChange={setInviteRole}
              />
            </div>
            <Button type="submit" disabled={inviting || !inviteEmail.trim()}>{inviting ? 'Buscando…' : 'Agregar a la liga'}</Button>
          </form>
          {inviteMissing && (
            <p className="ur-invite-missing" role="status">
              No hay una cuenta con ese correo.{' '}
              <button type="button" className="fs-underline" onClick={() => setShowCreateModal(true)}>Crear usuario</button>
            </p>
          )}
        </section>
      </main>

      {showAddModal && (
        <AddUserModal
          leagueId={league?.id}
          existingUserIds={existingUserIds}
          canAssignSuperAdmin={viewerIsSuperAdmin}
          onClose={() => setShowAddModal(false)}
          onAdded={handleMemberAdded}
        />
      )}

      {showCreateModal && (
        <CreateUserModal
          leagueId={league?.id}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleUserCreated}
        />
      )}

      {editingTeamsMember && (
        <CoachTeamsModal
          leagueId={league?.id}
          member={editingTeamsMember}
          onClose={() => setEditingTeamsMember(null)}
          onSaved={() => setCoachTeams(prev => ({ ...prev }))}
        />
      )}
    </div>
  )
}

export default UserManager
