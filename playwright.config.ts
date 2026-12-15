import { defineConfig, devices } from '@playwright/test'

/**
 * Testes de ponta a ponta: abrem o app de verdade (build de produção) num "iPhone" de 440×956.
 * Localmente roda no Chromium. No CI roda também no WebKit, o motor do Safari.
 */
const iphone = { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
const PORT = Number(process.env.E2E_PORT ?? 4173)

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'iphone-chromium', use: { ...devices['Desktop Chrome'], ...iphone } },
    ...(process.env.CI || process.env.E2E_WEBKIT
      ? [{ name: 'iphone-webkit', use: { ...devices['iPhone 15 Pro Max'], ...iphone } }]
      : []),
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
})
