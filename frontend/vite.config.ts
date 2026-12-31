import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { renderSitemapPayload } from './src/lib/sitemap.ts'

function resolveEnvConfig(mode: string) {
  const configDir = import.meta.dirname
  const rootEnv = loadEnv(mode, path.resolve(configDir, '..'), ['VITE_', 'PROJECT_'])
  const localEnv = loadEnv(mode, configDir, ['VITE_', 'PROJECT_'])

  const projectName = (
    process.env.PROJECT_NAME ||
    process.env.VITE_PROJECT_NAME ||
    localEnv.PROJECT_NAME ||
    localEnv.VITE_PROJECT_NAME ||
    rootEnv.PROJECT_NAME ||
    rootEnv.VITE_PROJECT_NAME ||
    ''
  ).trim()

  const projectUrl = (
    process.env.PROJECT_URL ||
    process.env.VITE_PROJECT_URL ||
    localEnv.PROJECT_URL ||
    localEnv.VITE_PROJECT_URL ||
    rootEnv.PROJECT_URL ||
    rootEnv.VITE_PROJECT_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '')

  return { projectName, projectUrl }
}

function projectHtmlEnvPlugin(projectName: string, projectUrl: string): Plugin {
  return {
    name: 'project-html-env',
    transformIndexHtml(html) {
      return html
        .replace(/%PROJECT_NAME%/g, projectName)
        .replace(/%PROJECT_URL%/g, projectUrl)
    },
  }
}

function sitemapDevPlugin(projectName: string, projectUrl: string): Plugin {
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
        siteUrl: projectUrl,
        projectName,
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
export default defineConfig(({ mode }) => {
  const { projectName, projectUrl } = resolveEnvConfig(mode)

  return {
    envPrefix: ['VITE_', 'PROJECT_'],
    define: {
      'import.meta.env.PROJECT_NAME': JSON.stringify(projectName),
      'import.meta.env.PROJECT_URL': JSON.stringify(projectUrl),
    },
    plugins: [
      react(),
      tailwindcss(),
      projectHtmlEnvPlugin(projectName, projectUrl),
      sitemapDevPlugin(projectName, projectUrl),
    ],
    server: {
      port: 5174,       // ← fixed port — never auto-increments
      strictPort: true, // ← if 5174 is busy, throw an error instead of silently switching
    },
  }
})
