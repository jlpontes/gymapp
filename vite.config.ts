import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

/** Versão do package.json: aparece no rodapé de Ajustes (src/lib/version.ts). */
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icon-180.png'],
      // woff2: a fonte de títulos e números entra no cache e funciona offline (o padrão só guarda js, css e html)
      // push-sw.js: aviso de fim do descanso para quem não tem Declarative Web Push (docs/IOS.md). Só acrescenta
      // os eventos push/notificationclick; o cache offline e o aviso de atualização continuam os do workbox.
      workbox: { globPatterns: ['**/*.{js,wasm,css,html,woff2}'], importScripts: ['push-sw.js'] },
      manifest: {
        name: 'GymApp',
        short_name: 'GymApp',
        lang: 'pt-BR',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#090c0a',
        theme_color: '#090c0a',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
