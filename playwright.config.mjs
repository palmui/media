import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  workers: 2,
  timeout: 30000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:5174', reducedMotion: 'reduce', trace: 'retain-on-failure' },
  webServer: { command: 'npm run serve', url: 'http://127.0.0.1:5174', reuseExistingServer: !process.env.CI },
})
