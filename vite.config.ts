import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Mejoras · E4: React y Supabase van en archivos aparte. Casi nunca
  // cambian, así que el celular los conserva entre versiones de la app.
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react'
          if (/node_modules\/(@supabase|iceberg-js)\//.test(id)) return 'vendor-supabase'
          return undefined
        },
      },
    },
  },
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
    VitePWA({
      registerType: 'autoUpdate',
      // Sin esto, el manifest y el service worker (de los que depende el
      // botón "Instalar app") solo existen en el build de producción, no en
      // `npm run dev` — sirve únicamente para poder probarlo en local.
      devOptions: {
        enabled: true,
      },
      // Precachea también las fuentes (solo los subconjuntos latinos, que son
      // los que usa el español) para que la app instalada no cambie de
      // tipografía cuando no hay señal.
      workbox: {
        globPatterns: ['**/*.{js,css,html}', '**/*-latin-*.woff2'],
        // Mejoras · E4: las pantallas del admin no se guardan en el celular
        // de los aficionados (se descargan solo cuando un admin entra).
        globIgnores: ['**/{AdminDashboard,SeasonAdministrator,MatchdayEditor,MatchdayCreator,MatchdayManager,TeamManager,VenueManager,UserManager,ConfigManager,CoachTeamManager,TournamentWizard,ActivityLogPage}-*.js'],
      },
      // Solo precachea el shell de la app (JS/CSS/HTML/íconos). Las llamadas
      // a Supabase pasan de largo del service worker: cachearlas arriesgaría
      // mostrar resultados/estadísticas desactualizados sin que el usuario
      // se dé cuenta de que está viendo datos viejos.
      manifest: {
        name: 'FlagStats',
        short_name: 'FlagStats',
        description: 'Calendario, resultados, tabla de posiciones y estadísticas de tu liga de flag football.',
        start_url: '/',
        display: 'standalone',
        background_color: '#F6F6F4',
        theme_color: '#e6007e',
        lang: 'es-MX',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
})
