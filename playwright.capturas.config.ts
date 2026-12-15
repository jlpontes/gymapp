import { defineConfig } from '@playwright/test'

/**
 * Capturas de tela de todas as telas com 12 semanas de dados de exemplo (não é teste: não roda no CI).
 * Uso: npm run build && npm run capturas  → pasta capturas/ (ou CAPTURAS_DIR=...)
 */
const PORT = Number(process.env.E2E_PORT ?? 4180)

export default defineConfig({
  testDir: 'e2e/capturas',
  testMatch: '*.capturas.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    actionTimeout: 10_000,
  },
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
  },
})
