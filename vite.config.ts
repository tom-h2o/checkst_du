import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Bedient /api/* im Dev-Server mit denselben Handlern, die auf Vercel als
 * Serverless-Funktionen laufen. Ohne DATABASE_URL in .env.local laeuft dazu
 * ein echtes Postgres im Arbeitsspeicher (PGlite).
 */
function localApi(): Plugin {
  return {
    name: 'checkstdu-local-api',
    apply: 'serve',
    async configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''))
      if (!process.env.DATABASE_URL) {
        const { openTestDb } = await import('./tests/db.ts')
        await openTestDb()
        server.config.logger.info('  Checkst du?: keine DATABASE_URL – verwende eine Test-Datenbank im Speicher.')
      }

      server.middlewares.use(async (req: IncomingMessage & { body?: unknown; query?: unknown }, res: ServerResponse, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const match = /^\/api\/([a-z-]+)$/.exec(url.pathname)
        if (!match) return next()

        // Wie auf Vercel: res.status(...).json(...)
        const reply = Object.assign(res, {
          status: (code: number) => ((res.statusCode = code), reply),
          json: (data: unknown) => {
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(data))
          },
        })
        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk)
          const raw = Buffer.concat(chunks).toString('utf8')
          req.body = raw && req.headers['content-type']?.includes('json') ? JSON.parse(raw) : raw
          req.query = Object.fromEntries(url.searchParams)
          const mod = await server.ssrLoadModule(`/api/${match[1]}.ts`)
          await mod.default(req, reply)
        } catch (err) {
          const { stack, message } = err as Partial<Error>
          server.config.logger.error(String(stack || err))
          reply.status(500).json({ error: 'dev', message: String(message || err) })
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
  test: { environment: 'node', include: ['tests/*.test.ts'] },
})
