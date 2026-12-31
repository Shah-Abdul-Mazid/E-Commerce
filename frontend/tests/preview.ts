import type { FullConfig } from '@playwright/test'
import { preview } from 'vite'

// Own the local server directly so teardown also works on Windows.
export default async function setup(config: FullConfig) {
  const { hostname, port } = new URL(config.projects[0].use.baseURL!)
  const server = await preview({ preview: { host: hostname, port: Number(port), strictPort: true } })
  return () => server.close()
}
