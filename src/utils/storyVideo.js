// Mejoras · D4 — Historia animada (video vertical para redes).
//
// No se redibuja la tarjeta en cada cuadro: el renderer la dibuja una vez
// completa y guarda en `canvas.fsAnim` una copia SIN contenido (fondo,
// encabezado y pie) y el rectángulo de cada bloque (partido destacado y
// cada renglón). Cada cuadro del video pega la base y luego recorta cada
// bloque de la tarjeta completa con su entrada animada. Con foto de fondo
// los bloques solo aparecen (sin deslizarse) para que el recorte no se note.

const INTRO = 0.55 // cortina del color de la liga
const FIRST = 0.75 // primer bloque
const STEP = 0.2 // entre bloques
const ENTER = 0.5 // duración de la entrada de cada bloque
const HOLD = 2.6 // tiempo quieto al final
export const VIDEO_FPS = 30

const easeOut = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
const easeInOut = t => {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** Arma la animación a partir de una tarjeta dibujada con `animate: true`. */
export function buildAnimation(card, { accent = '#2563EB', slide = true } = {}) {
  const anim = card?.fsAnim
  if (!anim) throw new Error('Esta imagen no se puede animar')
  const { base, items, scale } = anim
  const lastStart = FIRST + Math.max(0, items.length - 1) * STEP
  const duration = Math.min(16, Math.max(5, lastStart + ENTER + HOLD))

  function drawFrame(ctx, t) {
    const W = ctx.canvas.width
    const H = ctx.canvas.height
    const k = W / card.width // por si el destino es de otro tamaño
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(base, 0, 0, W, H)

    items.forEach((it, i) => {
      const p = easeOut((t - (FIRST + i * STEP)) / ENTER)
      if (p <= 0) return
      const sx = it.x * scale
      const sy = it.y * scale
      const sw = it.w * scale
      const sh = it.h * scale
      const dx = slide ? (1 - p) * -28 * scale : 0
      ctx.globalAlpha = p
      ctx.drawImage(card, sx, sy, sw, sh, (sx + dx) * k, sy * k, sw * k, sh * k)
    })
    ctx.globalAlpha = 1

    // Cortina de color que se recoge hacia arriba al empezar.
    const c = 1 - easeInOut(t / INTRO)
    if (c > 0) {
      ctx.fillStyle = accent
      ctx.fillRect(0, 0, W, H * c)
    }
    ctx.restore()
  }

  return { duration, drawFrame }
}

/** Reproduce la animación en bucle sobre `canvas`. Regresa cómo detenerla. */
export function playLoop(canvas, animation) {
  const ctx = canvas.getContext('2d')
  let raf = 0
  let start = 0
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    animation.drawFrame(ctx, animation.duration)
    return () => {}
  }
  const tick = now => {
    if (!start) start = now
    const t = ((now - start) / 1000) % (animation.duration + 0.6)
    animation.drawFrame(ctx, Math.min(t, animation.duration))
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
]

export function pickVideoMime() {
  if (typeof MediaRecorder === 'undefined') return null
  return MIME_CANDIDATES.find(m => MediaRecorder.isTypeSupported?.(m)) || null
}

export function canRecordVideo() {
  return typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && !!pickVideoMime()
}

/**
 * Graba la animación en tiempo real (dura lo mismo que el video).
 * Regresa { blob, ext } — mp4 donde el navegador lo permite (Safari,
 * Chrome reciente); si no, webm.
 */
export function recordAnimation(animation, { width, height, onProgress = () => {} }) {
  const mime = pickVideoMime()
  if (!mime || typeof document === 'undefined') {
    return Promise.reject(new Error('Este navegador no puede grabar video. Prueba con Chrome o Safari actualizados.'))
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  animation.drawFrame(ctx, 0)
  const stream = canvas.captureStream(VIDEO_FPS)
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
  const chunks = []
  recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data) }

  return new Promise((resolve, reject) => {
    let raf = 0
    let start = 0
    recorder.onerror = e => { cancelAnimationFrame(raf); reject(e.error || new Error('No se pudo grabar el video')) }
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop())
      const type = mime.split(';')[0]
      resolve({ blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' })
    }
    const tick = now => {
      if (!start) start = now
      const t = (now - start) / 1000
      animation.drawFrame(ctx, Math.min(t, animation.duration))
      onProgress(Math.min(1, t / animation.duration))
      if (t >= animation.duration + 0.15) {
        recorder.stop()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    recorder.start(250)
    raf = requestAnimationFrame(tick)
  })
}

/** Copia de un canvas (la base sin contenido para animar). */
export function cloneCanvas(canvas) {
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  copy.getContext('2d').drawImage(canvas, 0, 0)
  return copy
}
