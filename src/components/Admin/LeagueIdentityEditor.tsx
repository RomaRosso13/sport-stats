import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, ReactNode } from 'react'

import { useLeague } from '../../context/LeagueContext'
import { useOptionalTheme } from '../../context/ThemeContext'
import { useToast } from '../../context/ToastContext'
import { updateLeagueIdentity } from '../../services/league.service'
import { uploadImage } from '../../services/storage.service'
import { compressImage } from '../../utils/compressImage'
import { applyAccentColor } from '../../utils/applyAccentColor'
import { isValidHex } from '../../utils/colorMath'
import {
  BACKGROUND_LABELS, CORNER_LABELS, DEFAULT_ACCENT, HEADING_FONTS, HOME_LAYOUT_LABELS, NUMBER_STYLE_LABELS,
  PRIMARY_SWATCHES, SECONDARY_SWATCHES, THEME_PRESETS, VICTORY_SWATCHES,
  applyLeagueTheme, contrastMessage, loadHeadingFont, normalizeTheme, resolveColors
} from '../../utils/leagueTheme'
import type { BackgroundMode, Corners, HeadingFont, HomeLayout, LeagueTheme, LogoShape, NumberStyle } from '../../utils/leagueTheme'

import LeagueLogo from '../common/LeagueLogo'
import { Button, Field, SectionHeader } from '../ui'

import './LeagueIdentityEditor.css'

// Mejoras · B1.1 — Configuración → Identidad.
// Mientras se edita, TODO el sitio (este admin incluido) toma la identidad
// nueva al momento; si se sale sin guardar, vuelve la guardada.

type Draft = { name: string; image_url: string | null; primary_color: string; theme: LeagueTheme }
type LeagueRow = { id: number; name: string; image_url?: string | null; primary_color?: string | null; theme?: unknown }

function fromLeague(league: LeagueRow | null): Draft {
  return {
    name: league?.name || '',
    image_url: league?.image_url || null,
    primary_color: isValidHex(league?.primary_color) ? league!.primary_color!.toUpperCase() : DEFAULT_ACCENT,
    theme: normalizeTheme(league?.theme)
  }
}

const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b)

const SHAPE_LABELS_IMAGE: Record<LogoShape, string> = { circulo: 'Círculo', cuadrado: 'Cuadrado', escudo: 'Original' }
const SHAPE_LABELS_INITIALS: Record<LogoShape, string> = { circulo: 'Círculo', cuadrado: 'Cuadrado', escudo: 'Escudo' }

function Options<T extends string>({ value, options, onChange, render, className = '' }: {
  value: T
  options: Record<T, string>
  onChange: (v: T) => void
  render?: (key: T, label: string) => ReactNode
  className?: string
}) {
  return (
    <div className={`idn-opts ${className}`.trim()}>
      {(Object.keys(options) as T[]).map(key => (
        <button key={key} type="button" className="idn-opt" aria-pressed={value === key} onClick={() => onChange(key)}>
          {render ? render(key, options[key]) : options[key]}
        </button>
      ))}
    </div>
  )
}

function Swatches({ value, swatches, onChange, label, allowAuto }: {
  value: string | null
  swatches: string[]
  onChange: (v: string | null) => void
  label: string
  allowAuto?: string
}) {
  return (
    <div className="idn-swatches">
      {allowAuto && (
        <button type="button" className="idn-opt idn-auto" aria-pressed={value == null} onClick={() => onChange(null)}>{allowAuto}</button>
      )}
      {swatches.map(hex => (
        <button
          key={hex}
          type="button"
          className="idn-sw"
          style={{ background: hex }}
          aria-label={`${label} ${hex}`}
          aria-pressed={value?.toUpperCase() === hex}
          onClick={() => onChange(hex)}
        />
      ))}
      <label className="idn-custom">
        <input
          type="color"
          value={(value || '#000000').toLowerCase()}
          onChange={e => onChange(e.target.value.toUpperCase())}
          aria-label={`${label}: otro color`}
        />
        Otro
      </label>
    </div>
  )
}

function Block({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="idn-block">
      <h3 className="idn-label">{title}</h3>
      {children}
      {hint && <p className="idn-hint">{hint}</p>}
    </section>
  )
}

function LeagueIdentityEditor() {
  const { league, refreshLeague } = useLeague() as { league: LeagueRow; refreshLeague: () => Promise<void> }
  const themeCtx = useOptionalTheme()
  const setLeagueThemeDefault = themeCtx?.setLeagueThemeDefault
  const toast = useToast()

  const [saved, setSaved] = useState<Draft>(() => fromLeague(league))
  const [draft, setDraft] = useState<Draft>(() => fromLeague(league))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<null | 'logo' | 'mono' | 'cover'>(null)
  const leagueRef = useRef(league)
  useEffect(() => { leagueRef.current = league }, [league])

  const dirty = !same(draft, saved)
  const t = draft.theme
  const draftLeague = { name: draft.name, image_url: draft.image_url, primary_color: draft.primary_color, theme: t }
  const colors = resolveColors(draftLeague, t)
  const contrast = contrastMessage(colors.accent)

  // Las cuatro letras se cargan para poder verlas en los botones.
  useEffect(() => {
    (Object.keys(HEADING_FONTS) as HeadingFont[]).forEach(loadHeadingFont)
  }, [])

  // Vista previa en vivo sobre todo el sitio.
  useEffect(() => {
    applyAccentColor(draft.primary_color)
    applyLeagueTheme(draftLeague, t)
    setLeagueThemeDefault?.(t.background === 'tinta' ? 'dark' : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.primary_color, JSON.stringify(t), setLeagueThemeDefault])

  // Al salir, vuelve la identidad guardada.
  useEffect(() => () => {
    const l = leagueRef.current
    applyAccentColor(l?.primary_color)
    applyLeagueTheme(l)
    setLeagueThemeDefault?.(normalizeTheme(l?.theme).background === 'tinta' ? 'dark' : null)
  }, [setLeagueThemeDefault])

  const setTheme = (patch: Partial<LeagueTheme>) => setDraft(d => ({ ...d, theme: { ...d.theme, ...patch } }))

  function applyPreset(key: string) {
    const p = THEME_PRESETS.find(x => x.key === key)
    if (!p) return
    setDraft(d => ({ ...d, primary_color: p.primary_color, theme: { ...d.theme, ...p.theme } }))
  }

  async function handleUpload(kind: 'logo' | 'mono' | 'cover', e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setUploading(kind)
      const blob = await compressImage(file, kind === 'cover'
        ? { maxWidth: 1920, maxHeight: 1200, quality: 0.8 }
        : { maxWidth: 512, maxHeight: 512, quality: 0.9 })
      const url = await uploadImage(blob, 'league-hero')
      if (kind === 'logo') setDraft(d => ({ ...d, image_url: url }))
      else if (kind === 'mono') setTheme({ logo_mono_url: url })
      else setTheme({ cover_url: url })
    } catch (err) {
      console.error(err)
      toast.error(err?.message || 'No se pudo subir la imagen')
    } finally {
      setUploading(null)
    }
  }

  async function handleSave() {
    const name = draft.name.trim()
    if (!name) {
      toast.error('La liga necesita un nombre')
      return
    }
    try {
      setSaving(true)
      await updateLeagueIdentity(league.id, { name, imageUrl: draft.image_url, primaryColor: draft.primary_color, theme: draft.theme })
      await refreshLeague()
      const next = { ...draft, name }
      setSaved(next)
      setDraft(next)
      toast.success('Identidad guardada')
    } catch (err) {
      console.error(err)
      toast.error(err?.message || 'No se pudo guardar la identidad')
    } finally {
      setSaving(false)
    }
  }

  const activePreset = THEME_PRESETS.find(p => p.primary_color === draft.primary_color && Object.entries(p.theme).every(([k, v]) => t[k] === v))?.key
  const hasImage = !!draft.image_url

  return (
    <div className="idn">
      <div className="idn-controls">
        <SectionHeader title="Identidad de la liga" />
        <p className="cfg-help">Lo que elijas aquí viste todo el sitio: menú, portada, tabla, imágenes para redes y la vista previa al compartir enlaces. Mientras editas, lo ves en vivo; nada cambia para el público hasta que guardas.</p>

        <Block title="Empieza con una plantilla" hint="Cambia colores, fondo, letra, esquinas, números y diseño del Inicio. Tu nombre, logo y portada se quedan.">
          <div className="idn-presets">
            {THEME_PRESETS.map(p => (
              <button key={p.key} type="button" className="idn-preset" aria-pressed={activePreset === p.key} onClick={() => applyPreset(p.key)}>
                <span className="idn-preset-sw" aria-hidden="true">
                  <span style={{ background: p.primary_color }} />
                  <span style={{ background: p.theme.secondary_color || '#FFFFFF' }} />
                  <span style={{ background: p.theme.victory_color || '#15803D' }} />
                </span>
                {p.label}
              </button>
            ))}
          </div>
        </Block>

        <Block title="Nombre">
          <Field label="Nombre de la liga" value={draft.name} maxLength={60} onChange={e => setDraft(d => ({ ...d, name: (e.target as HTMLInputElement).value }))} />
        </Block>

        <Block
          title="Logo"
          hint="La app usa la versión correcta en cada lugar: a color en fondos claros, en una tinta sobre la cabecera de color y como ícono en la pestaña del navegador. Sin logo, se arma con las iniciales."
        >
          <div className="idn-logo-variants">
            <figure><span className="idn-tile is-light"><LeagueLogo league={draftLeague} theme={t} tone="color" className="idn-logo-lg" /></span><figcaption>Principal</figcaption></figure>
            <figure><span className="idn-tile is-dark"><LeagueLogo league={draftLeague} theme={t} tone="mono" monoColor="#FFFFFF" className="idn-logo-lg" /></span><figcaption>Una tinta</figcaption></figure>
            <figure><span className="idn-tile is-soft"><LeagueLogo league={draftLeague} theme={t} tone="color" className="idn-logo-md" /><LeagueLogo league={draftLeague} theme={t} tone="color" className="idn-logo-sm" /></span><figcaption>Ícono</figcaption></figure>
          </div>
          <div className="idn-row">
            <label className="fs-btn fs-btn--ghost fs-btn--sm idn-file">
              {uploading === 'logo' ? 'Subiendo…' : hasImage ? 'Cambiar logo' : 'Subir logo'}
              <input type="file" accept="image/png,image/jpeg" onChange={e => handleUpload('logo', e)} disabled={!!uploading} />
            </label>
            {hasImage && <Button variant="ghost" size="sm" onClick={() => setDraft(d => ({ ...d, image_url: null }))}>Usar iniciales</Button>}
            <label className="fs-btn fs-btn--ghost fs-btn--sm idn-file">
              {uploading === 'mono' ? 'Subiendo…' : t.logo_mono_url ? 'Cambiar versión en una tinta' : 'Versión en una tinta (opcional)'}
              <input type="file" accept="image/png" onChange={e => handleUpload('mono', e)} disabled={!!uploading} />
            </label>
            {t.logo_mono_url && <Button variant="ghost" size="sm" onClick={() => setTheme({ logo_mono_url: null })}>Quitar versión en una tinta</Button>}
          </div>
          <div className="idn-inline">
            <span className="idn-mini">{hasImage ? 'Recorte' : 'Forma'}</span>
            <Options value={t.logo_shape} options={hasImage ? SHAPE_LABELS_IMAGE : SHAPE_LABELS_INITIALS} onChange={v => setTheme({ logo_shape: v })} />
          </div>
        </Block>

        <Block title="Foto de portada" hint="Va detrás del nombre de la liga en el Inicio, teñida con el color principal para que el texto siempre se lea. Horizontal, de preferencia 1600 px o más de ancho.">
          {t.cover_url && <span className="idn-cover" style={{ backgroundImage: `url("${t.cover_url}")` }} />}
          <div className="idn-row">
            <label className="fs-btn fs-btn--ghost fs-btn--sm idn-file">
              {uploading === 'cover' ? 'Subiendo…' : t.cover_url ? 'Cambiar foto' : 'Subir foto'}
              <input type="file" accept="image/png,image/jpeg" onChange={e => handleUpload('cover', e)} disabled={!!uploading} />
            </label>
            {t.cover_url && <Button variant="ghost" size="sm" onClick={() => setTheme({ cover_url: null })}>Quitar foto</Button>}
          </div>
        </Block>

        <Block title="Color principal" hint={<span className={contrast.ok ? 'idn-ok' : 'idn-warn'}>{contrast.text}</span>}>
          <Swatches label="Color principal" value={draft.primary_color} swatches={PRIMARY_SWATCHES} onChange={v => setDraft(d => ({ ...d, primary_color: v || DEFAULT_ACCENT }))} />
        </Block>

        <Block title="Color de apoyo" hint="Cinta de arriba, “En vivo”, etiquetas de la crónica y franja del logo.">
          <Swatches label="Color de apoyo" value={t.secondary_color} swatches={SECONDARY_SWATCHES} allowAuto="Automático" onChange={v => setTheme({ secondary_color: v })} />
        </Block>

        <Block title="Color de victoria" hint="Resultados ganados (G), racha en la tabla, “Gana” en el partido destacado y números en color.">
          <Swatches label="Color de victoria" value={t.victory_color} swatches={VICTORY_SWATCHES} allowAuto="Verde" onChange={v => setTheme({ victory_color: v })} />
        </Block>

        <Block title="Fondo del sitio" hint={t.background === 'tinta' ? 'Tinta abre el sitio en modo oscuro. Cada visitante puede cambiarlo con el botón de la luna.' : t.background === 'color' ? 'La página toma un tinte de tu color y la cabecera va del color principal.' : undefined}>
          <Options<BackgroundMode>
            className="is-3"
            value={t.background}
            options={BACKGROUND_LABELS}
            onChange={v => setTheme({ background: v })}
            render={(key, label) => (
              <>
                <span className={`idn-bg-sw is-${key}`} style={key === 'color' ? { background: colors.accent } : undefined} />
                {label}
              </>
            )}
          />
        </Block>

        <Block title="Letra de los títulos">
          <Options<HeadingFont>
            className="is-4"
            value={t.heading_font}
            options={Object.fromEntries(Object.entries(HEADING_FONTS).map(([k, v]) => [k, v.label])) as Record<HeadingFont, string>}
            onChange={v => setTheme({ heading_font: v })}
            render={(key, label) => (
              <>
                <span className="idn-aa" style={{ fontFamily: HEADING_FONTS[key].family }}>Aa</span>
                {label}
              </>
            )}
          />
        </Block>

        <Block title="Estilo de números" hint="Marcadores, lugares de la tabla y números del partido destacado.">
          <Options<NumberStyle>
            className="is-3"
            value={t.number_style}
            options={NUMBER_STYLE_LABELS}
            onChange={v => setTheme({ number_style: v })}
            render={(key, label) => (
              <>
                <span className={`idn-num is-${key}`}>21</span>
                {label}
              </>
            )}
          />
        </Block>

        <Block title="Diseño del Inicio" hint={t.home_layout === 'marcador' ? 'Arriba va el último partido terminado de la categoría (o el próximo, si aún no hay).' : t.home_layout === 'tabla' ? 'La tabla y los módulos van primero; la crónica, al final.' : 'La crónica de la jornada va primero, como la nota principal.'}>
          <Options<HomeLayout>
            className="is-3"
            value={t.home_layout}
            options={HOME_LAYOUT_LABELS}
            onChange={v => setTheme({ home_layout: v })}
            render={(key, label) => (
              <>
                <span className={`idn-lay is-${key}`} aria-hidden="true"><i /><i /><i /></span>
                {label}
              </>
            )}
          />
        </Block>

        <Block title="Esquinas">
          <Options<Corners> className="is-3" value={t.corners} options={CORNER_LABELS} onChange={v => setTheme({ corners: v })} />
        </Block>

        <div className="idn-savebar">
          <span className="idn-savebar-note">{dirty ? 'Tienes cambios sin guardar' : 'Todo guardado'}</span>
          <Button variant="ghost" disabled={!dirty || saving} onClick={() => setDraft(saved)}>Descartar</Button>
          <Button disabled={!dirty || saving || !!uploading} onClick={handleSave}>{saving ? 'Guardando…' : 'Guardar identidad'}</Button>
        </div>
      </div>

      <aside className="idn-preview" aria-label="Vista previa">
        <span className="idn-label">Vista previa</span>
        <Preview league={draftLeague} theme={t} />
        <span className="idn-label">Así se ve al compartir</span>
        <SharePreview league={draftLeague} theme={t} />
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Vista previa: usa las mismas variables CSS que el sitio (ya aplicadas).
// ---------------------------------------------------------------------------

const TEAMS = [
  { name: 'Halcones', color: '#1D4ED8', rec: '7–1', form: 'GGG' },
  { name: 'Coyotes', color: '#A16207', rec: '6–2', form: 'GGP' },
  { name: 'Linces', color: '#0F766E', rec: '5–3', form: 'PGG' },
  { name: 'Toros', color: '#B91C1C', rec: '3–5', form: 'PGP' }
]

type PreviewProps = { league: { name: string; image_url: string | null; primary_color: string; theme: LeagueTheme }; theme: LeagueTheme }

function Preview({ league, theme }: PreviewProps) {
  const cover = theme.cover_url
  const match = (
    <div className="idp-match" key="match">
      <div className="idp-side" style={{ '--s': '#1D4ED8' } as CSSProperties}>
        <span className="idp-team">Halcones <span className="idp-win">Gana</span></span>
        <span className="idp-score fs-num is-win on-color">21</span>
      </div>
      <div className="idp-side is-right is-loss" style={{ '--s': '#B91C1C' } as CSSProperties}>
        <span className="idp-team">Toros</span>
        <span className="idp-score fs-num">14</span>
      </div>
    </div>
  )
  const chronicle = (
    <div className="idp-chron" key="chron">
      <span className="idp-chron-tag">Crónica · Jornada 9</span>
      <span className="idp-chron-text">Halcones se queda con el clásico y sigue invicto en casa.</span>
    </div>
  )
  const table = (
    <div className="idp-table" key="table">
      <span className="idp-h">Tabla</span>
      {TEAMS.map((tm, i) => (
        <div key={tm.name} className={`idp-row ${i === 0 ? 'is-leader' : ''}`}>
          <span className={`idp-rank fs-num ${i > 0 ? 'is-win' : ''}`}>{i + 1}</span>
          <span className="idp-bar" style={{ background: tm.color }} />
          <span className="idp-tname">{tm.name}</span>
          <span className="team-form-chips">
            {tm.form.split('').map((r, j) => <span key={j} className={`team-form-chip result-${r}`}>{r}</span>)}
          </span>
          <b>{tm.rec}</b>
        </div>
      ))}
    </div>
  )
  const blocks = theme.home_layout === 'marcador' ? [match, chronicle, table] : theme.home_layout === 'tabla' ? [table, chronicle] : [chronicle, table]

  return (
    <div className={`idp is-${theme.background}`}>
      <div className="idp-tape" />
      <div className="idp-header">
        <LeagueLogo league={league} theme={theme} className="idp-logo" />
        <span className="idp-name">{league.name || 'Tu liga'}</span>
        <span className="idp-nav"><span className="is-on">Inicio</span><span>Calendario</span><span>Tabla</span></span>
      </div>
      <div className="idp-ticker"><span className="idp-live"><i className="fs-live" />En vivo</span>Linces 14 · 7 Búhos</div>
      <div className="idp-body">
        <div className={`idp-mast ${cover ? 'has-cover' : ''}`} style={cover ? ({ '--cover-url': `url("${cover}")` } as CSSProperties) : undefined}>
          <span className="idp-eyebrow">Temporada 2027 · Varonil</span>
          <span className="idp-title">{league.name || 'Tu liga'}</span>
        </div>
        {blocks}
        <div className="idp-actions">
          <span className="fs-btn fs-btn--sm">Ver resultados</span>
          <span className="fs-btn fs-btn--ghost fs-btn--sm">Calendario</span>
        </div>
      </div>
    </div>
  )
}

function SharePreview({ league, theme }: PreviewProps) {
  return (
    <div className="idp-share">
      <div className="idp-og">
        <div className="idp-tape" />
        <div className="idp-og-body">
          <span className="idp-og-eyebrow"><LeagueLogo league={league} theme={theme} tone="color" className="idp-og-logo" />{league.name}</span>
          <div className="idp-og-match">
            <span style={{ background: '#1D4ED8' }}><b>Halcones</b><i className="fs-num is-win on-color">21</i></span>
            <span style={{ background: '#B91C1C' }}><b>Toros</b><i className="fs-num">14</i></span>
          </div>
        </div>
        <div className="idp-og-foot"><span>Resultado final</span><b>flag-stats.com</b></div>
      </div>
      <div className="idp-share-text"><b>Halcones 21–14 Toros</b><span>Resultado final · {league.name}</span></div>
    </div>
  )
}

export default LeagueIdentityEditor
