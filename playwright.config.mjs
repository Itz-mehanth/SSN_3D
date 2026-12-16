import { defineConfig } from '@playwright/test'

const software = process.env.SSN_SOFTWARE_WEBGL === '1'

export default defineConfig({
  testDir: './apps/web/tests',
  globalSetup: './apps/web/tests/preview-server.mjs',
  workers: 1,
  timeout: software ? 65_000 : 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: process.env.SSN_BROWSER_CHANNEL ?? 'chrome',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    launchOptions: software ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : undefined,
  },
})
