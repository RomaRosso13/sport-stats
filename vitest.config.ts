import { defineConfig } from 'vitest/config'

// Mejoras · E1: pruebas de la lógica pura (tabla, desempates, torneo).
// Config aparte de vite.config.ts para no cargar React/PWA en las pruebas.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{js,ts}']
  }
})
