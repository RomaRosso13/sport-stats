import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'

import { Button, Field, SectionHeader, Toggle } from '../ui'
import { useUndo } from '../../context/UndoContext'
import { reinsert } from '../../utils/undoQueue'
import { deleteSponsor, getSponsorsByLeagueId, reorderSponsors, saveSponsor } from '../../services/sponsor.service.js'
import { uploadImage } from '../../services/storage.service'
import { compressImage } from '../../utils/compressImage'

import './SponsorsEditor.css'

// Mejoras · D3 — Patrocinadores: logo, nombre y enlace. Cada uno decide si
// sale en el pie del sitio y/o en las imágenes que se descargan.

type Sponsor = {
  id?: number
  league_id: number
  name: string
  logo_url: string | null
  link_url: string | null
  sort_order: number
  active: boolean
  on_site: boolean
  on_images: boolean
}

const blank = (leagueId: number, order: number): Sponsor => ({
  league_id: leagueId, name: '', logo_url: null, link_url: null, sort_order: order, active: true, on_site: true, on_images: true
})

function normalizeLink(raw: string) {
  const v = raw.trim()
  if (!v) return null
  return /^https?:\/\//i.test(v) ? v : `https://${v}`
}

function SponsorsEditor({ leagueId }: { leagueId: number }) {
  const undo = useUndo()
  const [sponsors, setSponsors] = useState<Sponsor[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState<Sponsor | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    getSponsorsByLeagueId(leagueId)
      .then(rows => { if (alive) setSponsors(rows || []) })
      .catch(err => {
        console.error(err)
        if (alive) {
          setSponsors([])
          setLoadError('No se pudieron cargar los patrocinadores. ¿Ya se corrió el script 2026-12-17_sponsors.sql?')
        }
      })
    return () => { alive = false }
  }, [leagueId])

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function edit(s: Sponsor | null) {
    setDraft(s)
    setFile(null)
    setPreview(null)
    setError('')
  }

  function pickFile(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!['image/png', 'image/jpeg'].includes(f.type)) {
      setError('Solo se aceptan imágenes PNG o JPG')
      return
    }
    setError('')
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function save(e) {
    e.preventDefault()
    if (!draft) return
    if (!draft.name.trim()) { setError('Escribe el nombre del patrocinador'); return }
    try {
      setSaving(true)
      setError('')
      let logo = draft.logo_url
      if (file) {
        const compressed = await compressImage(file, { maxWidth: 600, maxHeight: 300, quality: 0.9 })
        logo = await uploadImage(compressed, 'sponsors')
      }
      const row = await saveSponsor({ ...draft, name: draft.name.trim(), link_url: normalizeLink(draft.link_url || ''), logo_url: logo })
      setSponsors(prev => {
        const list = prev || []
        return draft.id ? list.map(s => (s.id === row.id ? row : s)) : [...list, row]
      })
      edit(null)
    } catch (err) {
      console.error(err)
      setError(err.message || 'No se pudo guardar el patrocinador')
    } finally {
      setSaving(false)
    }
  }

  async function toggle(s: Sponsor, field: 'active' | 'on_site' | 'on_images') {
    const next = { ...s, [field]: !s[field] }
    setSponsors(prev => prev && prev.map(x => (x.id === s.id ? next : x)))
    try {
      await saveSponsor({ id: s.id, [field]: next[field] })
    } catch (err) {
      console.error(err)
      setSponsors(prev => prev && prev.map(x => (x.id === s.id ? s : x)))
    }
  }

  async function move(index: number, dir: -1 | 1) {
    if (!sponsors) return
    const list = [...sponsors]
    const [item] = list.splice(index, 1)
    list.splice(index + dir, 0, item)
    setSponsors(list.map((s, i) => ({ ...s, sort_order: i })))
    try {
      await reorderSponsors(list.map(s => s.id))
    } catch (err) {
      console.error(err)
    }
  }

  function remove(s: Sponsor) {
    // B11: sin pregunta; se borra cuando se acaba la cuenta del aviso.
    const index = (sponsors || []).findIndex(x => x.id === s.id)
    undo.remove({
      title: 'Patrocinador eliminado',
      detail: s.name,
      doneTitle: `Listo, ${s.name} está de vuelta`,
      hide: () => {
        setSponsors(prev => prev && prev.filter(x => x.id !== s.id))
        if (draft?.id === s.id) edit(null)
      },
      restore: () => setSponsors(prev => prev && reinsert(prev, s, index)),
      commit: () => deleteSponsor(s.id),
      failMessage: 'No se pudo eliminar el patrocinador'
    })
  }

  const list = sponsors || []
  const logoShown = preview || draft?.logo_url

  return (
    <div className="adm-split">
      <section className="adm-main">
        <SectionHeader
          title="Patrocinadores"
          action={<span className="cfg-count">{list.filter(s => s.active).length} activos</span>}
        />
        <p className="cfg-help">Salen en el pie del sitio y en el pie de las imágenes que se descargan. Puedes elegir dónde aparece cada uno.</p>
        {loadError && <p className="modal-error">{loadError}</p>}
        {sponsors && list.length === 0 && !loadError && <p className="sp-empty">Todavía no hay patrocinadores.</p>}
        <ol className="cfg-list">
          {list.map((s, index) => (
            <li key={s.id} className={`cfg-row sp-row ${s.active ? '' : 'is-off'}`} style={{ '--i': index } as CSSProperties}>
              <span className="sp-logo">{s.logo_url ? <img src={s.logo_url} alt="" /> : <span>{s.name.charAt(0).toUpperCase()}</span>}</span>
              <span className="cfg-row-text">
                <b>{s.name}</b>
                <span>{[s.on_site && 'Sitio', s.on_images && 'Imágenes'].filter(Boolean).join(' · ') || 'Oculto'}{s.link_url ? ` · ${s.link_url.replace(/^https?:\/\//, '')}` : ''}</span>
              </span>
              <button type="button" className="cfg-mv" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Subir ${s.name}`}>↑</button>
              <button type="button" className="cfg-mv" disabled={index === list.length - 1} onClick={() => move(index, 1)} aria-label={`Bajar ${s.name}`}>↓</button>
              <button type="button" className="sp-edit fs-underline" onClick={() => edit(s)}>Editar</button>
              <Toggle checked={s.active} onChange={() => toggle(s, 'active')} ariaLabel={`Mostrar ${s.name}`} />
            </li>
          ))}
        </ol>
        <div className="cfg-actions">
          <Button onClick={() => edit(blank(leagueId, list.length))} disabled={!!loadError}>+ Agregar patrocinador</Button>
        </div>
      </section>

      {draft && (
        <section className="adm-side">
          <SectionHeader as="h3" title={draft.id ? 'Editar patrocinador' : 'Nuevo patrocinador'} />
          <form className="cfg-form" onSubmit={save}>
            <Field label="Nombre" value={draft.name} maxLength={80} onChange={e => setDraft({ ...draft, name: e.target.value })} autoFocus />
            <div className="sp-upload-row">
              <span className="sp-logo is-big">{logoShown ? <img src={logoShown} alt="" /> : <span>{draft.name.charAt(0).toUpperCase() || '?'}</span>}</span>
              <label className="cfg-upload">
                <input type="file" accept="image/png,image/jpeg" onChange={pickFile} />
                <span>{logoShown ? 'Cambiar logo' : '+ Subir logo'}</span>
              </label>
            </div>
            <p className="cfg-help">Mejor un PNG con fondo transparente.</p>
            <Field label="Enlace (opcional)" placeholder="instagram.com/patrocinador" value={draft.link_url || ''} onChange={e => setDraft({ ...draft, link_url: e.target.value })} />
            <Toggle label="Mostrar en el pie del sitio" checked={draft.on_site} onChange={v => setDraft({ ...draft, on_site: v })} />
            <Toggle label="Mostrar en las imágenes" checked={draft.on_images} onChange={v => setDraft({ ...draft, on_images: v })} />
            {error && <p className="modal-error">{error}</p>}
            <div className="cfg-actions sp-actions">
              {draft.id && <button type="button" className="sp-delete fs-underline" onClick={() => remove(draft)}>Eliminar</button>}
              <Button variant="ghost" type="button" onClick={() => edit(null)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
            </div>
          </form>
        </section>
      )}
    </div>
  )
}

export default SponsorsEditor
