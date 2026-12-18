// Mejoras · A4 — Vista previa al compartir enlaces (Vercel Routing Middleware).
// Cuando quien pide una página de liga es el lector de vista previa de una
// red (WhatsApp, Facebook, iMessage, Telegram…), se le responde con el
// título, la descripción y la imagen de ESE partido/equipo/jugador. Para
// cualquier otro visitante no cambia nada: sigue la app normal.

import { next } from '@vercel/functions'
import { buildShareMeta, isPreviewBot, shareHtml } from './api/_share'

export const config = {
  // Rutas de liga de 1 a 3 segmentos; lo demás ni siquiera pasa por aquí.
  matcher: ['/((?!api/|assets/|icons/|sw\\.js|registerSW\\.js|workbox-|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|og-image\\.jpg).+)']
}

export default async function middleware(request: Request) {
  if (!isPreviewBot(request.headers.get('user-agent'))) return next()

  try {
    const { pathname, origin } = new URL(request.url)
    const meta = await buildShareMeta(pathname, origin)
    if (!meta) return next()
    return new Response(shareHtml(meta), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600'
      }
    })
  } catch {
    return next()
  }
}
