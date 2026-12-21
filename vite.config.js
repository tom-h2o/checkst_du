import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Bedient /api/* im Dev-Server mit denselben Handlern, die auf Vercel als
 * Serverless-Funktionen laufen. Ohne DATABASE_URL in .env.local laeuft dazu
 * ein echtes Postgres im Arbeitsspeicher (PGlite).
 */
function localApi() {
  return {
    name: 'checkstdu-local-api',
    apply: 'serve',
    async configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''))
      if (!process.env.DATABASE_URL) {
        const { openTestDb } = await import('./tests/db.js')
        await openTestDb()
        server.config.logger.info('  Checkst du?: keine DATABASE_URL – verwende eine Test-Datenbank im Speicher.')
      }

      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost')
        const match = /^\/api\/([a-z-]+)$/.exec(url.pathname)
        if (!match) return next()

        res.status = (code) => ((res.statusCode = code), res)
        res.json = (data) => {
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(data))
        }
        try {
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          const raw = Buffer.concat(chunks).toString('utf8')
          req.body = raw && req.headers['content-type']?.includes('json') ? JSON.parse(raw) : raw
          req.query = Object.fromEntries(url.searchParams)
          const mod = await server.ssrLoadModule(`/api/${match[1]}.js`)
          await mod.default(req, res)
        } catch (err) {
          server.config.logger.error(String(err.stack || err))
          res.status(500).json({ error: 'dev', message: String(err.message || err) })
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localApi(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-v2.png'],
      manifest: {
        name: 'Checkst du? – Jugendwörter',
        short_name: 'Checkst du?',
        description: 'Karteikarten für deutsche Jugendwörter mit Erklärung und Beispielsätzen.',
        lang: 'de',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#faf8f5',
        theme_color: '#faf8f5',
        icons: [
          { src: 'icon-v2-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-v2-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-v2-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/^\/api\//],
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/*.test.js'] },
})
