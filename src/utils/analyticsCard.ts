// Mejoras · E3 — Imagen "Para tus patrocinadores": 1080×1080 con los números
// de la liga en el periodo elegido. Se dibuja en un canvas y se descarga.

type CardData = { leagueName: string; periodLabel: string; views: number; visitors: number; mobileShare?: number | null; accent?: string | null }

const DISPLAY = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif"
const BODY = "'Inter Variable', 'Inter', system-ui, sans-serif"
const fmt = (n: number) => n.toLocaleString('es-MX')

export async function downloadStatsCard(data: CardData) {
  try {
    await Promise.all([document.fonts.load(`800 120px ${DISPLAY}`), document.fonts.load(`600 40px ${BODY}`)])
  } catch { /* se usa la fuente del sistema */ }
  const S = 1080
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo generar la imagen')

  ctx.fillStyle = '#0E0E10'
  ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = data.accent && /^#[0-9a-f]{6}$/i.test(data.accent) ? data.accent : '#FACC15'
  ctx.fillRect(0, 0, S, 18)

  const pad = 88
  ctx.fillStyle = '#B9B9C0'
  ctx.font = `700 30px ${BODY}`
  ctx.fillText(data.periodLabel.toUpperCase(), pad, 150)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 64px ${DISPLAY}`
  wrap(ctx, data.leagueName, pad, 230, S - pad * 2, 72, 2)

  const rows: [string, string][] = [
    [fmt(data.views), 'visitas'],
    [fmt(data.visitors), 'aficionados distintos']
  ]
  if (data.mobileShare != null) rows.push([`${data.mobileShare}%`, 'desde celular'])
  let y = 470
  for (const [big, small] of rows) {
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `800 150px ${DISPLAY}`
    ctx.fillText(big, pad, y)
    ctx.fillStyle = '#D4D4D8'
    ctx.font = `600 36px ${BODY}`
    ctx.fillText(small, pad, y + 52)
    y += 200
  }

  ctx.fillStyle = '#8A8A93'
  ctx.font = `600 26px ${BODY}`
  ctx.fillText('Medido con FlagStats · sin cookies', pad, S - 70)

  const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))), 'image/png'))
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${data.leagueName.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-visitas.png`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, line: number, maxLines: number) {
  const words = text.split(/\s+/)
  let current = ''
  let lines = 0
  for (const w of words) {
    const test = current ? `${current} ${w}` : w
    if (ctx.measureText(test).width > max && current) {
      ctx.fillText(current, x, y + lines * line)
      lines++
      current = w
      if (lines === maxLines - 1) break
    } else current = test
  }
  if (lines < maxLines) ctx.fillText(current, x, y + lines * line)
}
