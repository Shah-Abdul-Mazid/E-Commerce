import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4187'

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    baseURL,
    channel: 'chrome',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  globalSetup: './tests/preview.ts',
})
