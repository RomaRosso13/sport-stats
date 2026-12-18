import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { Button, Segmented, Toggle } from '../ui'
import { isValidHex } from '../../utils/colorMath'
import { defaultExportBackground, getImageSponsors, setExportSponsorsVisible, BACKGROUND_OPTIONS } from '../../utils/exportKit'
import { EXPORT_SCALE } from '../../utils/exportCardConfig'
import { withTimeout } from '../../utils/canvasExport'
import { buildAnimation, canRecordVideo, playLoop, recordAnimation } from '../../utils/storyVideo'

import './ExportPanel.css'
import { trackAction } from '../../libs/tracker'

// Rediseño 2027 · Fase 5.5 (E1) — Marco común de "Descargar imagen".
// Cada panel (jornada, tabla, estadísticas) solo aporta sus opciones
// propias y su función de dibujo; aquí viven el modal, las opciones de
// fondo/color/foto/formato/subtítulo, la vista previa y descargar/compartir.
// La vista previa es el MISMO canvas que se descarga, a menor escala.

export type ExportCommon = {
  backgroundMode: 'light' | 'dark' | 'image'
  baseColor: string
  backgroundImageUrl: string | null
  format: 'square' | 'story'
  subtitle: string
  /** Mejoras · D3 — logos de patrocinadores en el pie. */
  showSponsors: boolean
}

type ExportShellProps = {
  heading: string
  fileName: string
  shareTitle?: string
  shareText?: string
  league: { id?: number; primary_color?: string | null } | null
  recommended: { format: 'square' | 'story'; subtitle: string }
  render: (common: ExportCommon, scale: number) => Promise<HTMLCanvasElement>
  /** Cambia cuando cambia algo propio del panel, para redibujar la vista previa. */
  previewKey: string
  /** Se llama con "Usar valores recomendados" para reiniciar lo propio del panel. */
  onReset?: () => void
  onClose: () => void
  children?: ReactNode
  /** Mejoras · D4 — si se da, se puede bajar también como historia animada (video). */
  renderAnimated?: (common: ExportCommon, scale: number) => Promise<HTMLCanvasElement>
}

const FORMAT_OPTIONS = [
  { value: 'square' as const, label: 'Cuadrado' },
  { value: 'story' as const, label: 'Historia' }
]
const OUTPUT_OPTIONS = [
  { value: 'image' as const, label: 'Imagen' },
  { value: 'video' as const, label: 'Video animado' }
]
const EXTRA_SWATCHES = ['#0E0E10', '#2563EB', '#16A34A', '#E6007E', '#F97316']

function leagueAccent(league) {
  return isValidHex(league?.primary_color) ? league.primary_color : '#2563EB'
}

function buildDefaults(league, recommended): ExportCommon {
  return {
    backgroundMode: defaultExportBackground(league),
    baseColor: leagueAccent(league),
    backgroundImageUrl: null,
    format: recommended.format,
    subtitle: recommended.subtitle,
    showSponsors: true
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen'))), 'image/png')
  })
}

export function ExportOption({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="xp-opt">
      <span className="xp-opt-label">{label}</span>
      {children}
      {hint && <span className="xp-opt-hint">{hint}</span>}
    </div>
  )
}

function ExportShell({ heading, fileName, shareTitle, shareText, league, recommended, render, previewKey, onReset, onClose, children, renderAnimated }: ExportShellProps) {
  const [common, setCommon] = useState<ExportCommon>(() => buildDefaults(league, recommended))
  const [imageName, setImageName] = useState('')
  const [generating, setGenerating] = useState(false)
  const [previewBusy, setPreviewBusy] = useState(true)
  const [error, setError] = useState('')
  const previewRef = useRef<HTMLDivElement>(null)
  const requestRef = useRef(0)
  const [hasSponsors, setHasSponsors] = useState(false)
  // Mejoras · D4 — salida imagen o video (el video siempre es vertical).
  const videoSupported = !!renderAnimated && canRecordVideo()
  const [output, setOutput] = useState<'image' | 'video'>('image')
  const isVideo = output === 'video' && videoSupported
  const [recording, setRecording] = useState<number | null>(null)
  const stopPreviewRef = useRef<() => void>(() => {})
  // El pie de cada imagen lee si van los patrocinadores justo antes de dibujar.
  const renderRef = useRef(render)
  renderRef.current = (c: ExportCommon, scale: number) => {
    setExportSponsorsVisible(c.showSponsors)
    if (isVideo && renderAnimated) return renderAnimated({ ...c, format: 'story' }, scale)
    return render(c, scale)
  }
  useEffect(() => () => stopPreviewRef.current(), [])

  const leagueId = league?.id
  useEffect(() => {
    let alive = true
    getImageSponsors(leagueId).then(rows => { if (alive) setHasSponsors(rows.length > 0) }).catch(() => {})
    return () => { alive = false }
  }, [leagueId])

  const accent = leagueAccent(league)
  const swatches = [accent, ...EXTRA_SWATCHES.filter(c => c.toLowerCase() !== accent.toLowerCase())]
  const commonKey = JSON.stringify(common)
  const outputKey = isVideo ? 'video' : 'image'

  function update(patch: Partial<ExportCommon>) {
    setCommon(prev => ({ ...prev, ...patch }))
  }

  // Escape cierra; el scroll de la página se congela mientras está abierto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  // Libera la foto subida al cambiarla o cerrar.
  useEffect(() => {
    const url = common.backgroundImageUrl
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [common.backgroundImageUrl])

  // Vista previa: el mismo dibujo a escala 2, con un respiro para no
  // redibujar en cada tecla del subtítulo. Solo se queda el último.
  useEffect(() => {
    const id = ++requestRef.current
    setPreviewBusy(true)
    const timer = setTimeout(async () => {
      try {
        const settings = JSON.parse(commonKey)
        const card = await renderRef.current(settings, 2)
        if (id !== requestRef.current || !previewRef.current) return
        stopPreviewRef.current()
        stopPreviewRef.current = () => {}
        let canvas = card
        if (outputKey === 'video') {
          canvas = document.createElement('canvas')
          canvas.width = card.width
          canvas.height = card.height
          stopPreviewRef.current = playLoop(canvas, buildAnimation(card, { accent: settings.baseColor, slide: settings.backgroundMode !== 'image' }))
        }
        canvas.className = 'xp-canvas'
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `Vista previa: ${heading}`)
        previewRef.current.replaceChildren(canvas)
        setError('')
      } catch (err) {
        console.error(err)
        if (id === requestRef.current) setError('No se pudo dibujar la vista previa')
      } finally {
        if (id === requestRef.current) setPreviewBusy(false)
      }
    }, 160)
    return () => clearTimeout(timer)
  }, [commonKey, previewKey, heading, outputKey])

  function handleReset() {
    setImageName('')
    setCommon(buildDefaults(league, recommended))
    onReset?.()
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageName(file.name)
    update({ backgroundMode: 'image', backgroundImageUrl: URL.createObjectURL(file) })
  }

  async function generateBlob() {
    const canvas = await withTimeout(
      renderRef.current(common, EXPORT_SCALE),
      10000,
      'La imagen tardó demasiado en generarse. Intenta de nuevo o usa otra foto de fondo.'
    ) as HTMLCanvasElement
    return canvasToBlob(canvas)
  }

  function download(blob: Blob) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileName}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function runVideo(share: boolean) {
    try {
      setGenerating(true)
      setError('')
      setRecording(0)
      const card = await withTimeout(
        renderRef.current(common, EXPORT_SCALE),
        10000,
        'La imagen tardó demasiado en generarse. Intenta de nuevo o usa otra foto de fondo.'
      ) as HTMLCanvasElement
      const animation = buildAnimation(card, { accent: common.baseColor, slide: common.backgroundMode !== 'image' })
      const { blob, ext } = await recordAnimation(animation, { width: card.width, height: card.height, onProgress: setRecording })
      const file = new File([blob], `${fileName}.${ext}`, { type: blob.type })
      const canShare = share && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })
      if (canShare) {
        await navigator.share({ files: [file], title: shareTitle || heading, text: shareText })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error(err)
        setError(err?.message || 'No se pudo generar el video')
      }
    } finally {
      setGenerating(false)
      setRecording(null)
    }
  }

  async function run(share: boolean) {
    trackAction('share_image') // Mejoras · E3
    if (isVideo) return runVideo(share)
    try {
      setGenerating(true)
      setError('')
      const blob = await generateBlob()
      const file = new File([blob], `${fileName}.png`, { type: 'image/png' })
      const canShare = share && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })
      if (canShare) {
        await navigator.share({ files: [file], title: shareTitle || heading, text: shareText })
      } else {
        download(blob)
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error(err)
        setError(err?.message || 'No se pudo generar la imagen')
      }
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="xp-backdrop" onClick={onClose}>
      <div className="xp-panel" role="dialog" aria-modal="true" aria-labelledby="xp-title" onClick={e => e.stopPropagation()}>
        <header className="xp-head">
          <div>
            <span className="fs-eyebrow">{isVideo ? 'Descargar video' : 'Descargar imagen'}</span>
            <h2 id="xp-title" className="xp-title">{heading}</h2>
          </div>
          <button type="button" className="xp-close" onClick={onClose} aria-label="Cerrar">×</button>
        </header>

        <div className="xp-body">
          <div className={`xp-preview is-${isVideo ? 'story' : common.format} ${previewBusy ? 'is-busy' : ''}`}>
            <div ref={previewRef} className="xp-preview-frame" />
          </div>

          <div className="xp-options">
            {videoSupported && (
              <ExportOption label="Salida" hint={isVideo ? 'Historia vertical de unos segundos para Instagram, WhatsApp o TikTok.' : undefined}>
                <Segmented label="Salida" block options={OUTPUT_OPTIONS} value={output} onChange={setOutput} />
              </ExportOption>
            )}

            {children}

            <ExportOption label="Fondo">
              <Segmented
                label="Fondo"
                block
                options={BACKGROUND_OPTIONS as { value: ExportCommon['backgroundMode']; label: string }[]}
                value={common.backgroundMode}
                onChange={v => update({ backgroundMode: v })}
              />
            </ExportOption>

            {common.backgroundMode === 'image' && (
              <label className={`xp-upload ${imageName ? 'has-file' : ''}`}>
                <span>{imageName || 'Subir foto de fondo'}</span>
                <span className="xp-upload-cta">{imageName ? 'Cambiar' : 'Elegir'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} hidden />
              </label>
            )}

            <ExportOption label="Color de acento">
              <div className="xp-swatches">
                {swatches.map(color => (
                  <button
                    key={color}
                    type="button"
                    className={`xp-swatch ${common.baseColor.toLowerCase() === color.toLowerCase() ? 'is-on' : ''}`}
                    style={{ background: color }}
                    onClick={() => update({ baseColor: color })}
                    aria-label={`Acento ${color}`}
                    aria-pressed={common.baseColor.toLowerCase() === color.toLowerCase()}
                  />
                ))}
                <input
                  type="color"
                  className="xp-swatch xp-swatch-custom"
                  value={common.baseColor}
                  onChange={e => update({ baseColor: e.target.value })}
                  aria-label="Color personalizado"
                />
              </div>
            </ExportOption>

            {!isVideo && (
              <ExportOption label="Formato">
                <Segmented label="Formato" block options={FORMAT_OPTIONS} value={common.format} onChange={v => update({ format: v })} />
              </ExportOption>
            )}

            <ExportOption label="Subtítulo">
              <input
                type="text"
                className="xp-input"
                value={common.subtitle}
                onChange={e => update({ subtitle: e.target.value })}
                placeholder="Categoría · Temporada"
              />
            </ExportOption>

            {hasSponsors && (
              <Toggle label="Mostrar patrocinadores" checked={common.showSponsors} onChange={v => update({ showSponsors: v })} />
            )}

            <button type="button" className="xp-reset fs-underline" onClick={handleReset}>Usar valores recomendados</button>
          </div>
        </div>

        {error && <p className="xp-error" role="alert">{error}</p>}

        <footer className="xp-actions">
          <Button variant="ghost" onClick={() => run(true)} disabled={generating}>Compartir</Button>
          <Button variant="accent" arrow onClick={() => run(false)} disabled={generating}>
            {recording != null
              ? `Grabando… ${Math.round(recording * 100)}%`
              : generating ? 'Generando…' : isVideo ? 'Descargar video' : 'Descargar imagen'}
          </Button>
        </footer>
      </div>
    </div>
  )
}

export default ExportShell
