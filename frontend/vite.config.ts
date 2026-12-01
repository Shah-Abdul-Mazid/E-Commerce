import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { renderSitemapPayload } from './src/lib/sitemap.ts'

function sitemapDevPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (
      handler: (
        req: { url?: string; headers: Record<string, string | string[] | undefined> },
        res: {
          statusCode: number
          setHeader: (name: string, value: string) => void
          end: (body: string) => void
        },
        next: () => void,
      ) => void,
    ) => void
  }) => {
    middlewares.use((req, res, next) => {
      const requestUrl = req.url || '/'
      const parsed = new URL(requestUrl, 'http://localhost')
      if (parsed.pathname !== '/sitemap.xml') {
        next()
        return
      }

      const acceptHeader = Array.isArray(req.headers.accept)
        ? req.headers.accept.join(',')
        : req.headers.accept || ''
      const uaHeader = Array.isArray(req.headers['user-agent'])
        ? req.headers['user-agent'].join(',')
        : req.headers['user-agent'] || ''

      const { body, headers } = renderSitemapPayload({
        format: parsed.searchParams.get('format'),
        accept: acceptHeader,
        userAgent: uaHeader,
        buildTimestamp: process.env.VITE_BUILD_TIMESTAMP,
      })

      res.statusCode = 200
      for (const [key, value] of Object.entries(headers)) {
        res.setHeader(key, value)
      }
      res.end(body)
    })
  }

  return {
    name: 'ezopy-sitemap-middleware',
    configureServer(server) {
      attachMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), sitemapDevPlugin()],
  server: {
    port: 5174,       // ← fixed port — never auto-increments
    strictPort: true, // ← if 5174 is busy, throw an error instead of silently switching
  },
})
