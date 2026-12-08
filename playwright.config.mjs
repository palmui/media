import { defineConfig } from '@playwright/test'
export default defineConfig({
  forbidOnly: !!process.env.CI,
  workers: 2,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:5174', trace: 'retain-on-failure' },
  projects: [
    { name: 'video', testDir: './e2e', timeout: 30000, use: { reducedMotion: 'reduce' } },
    { name: 'images', testDir: './tests/browser', timeout: 15000 },
  ],
  webServer: { command: 'npm run serve', url: 'http://127.0.0.1:5174', reuseExistingServer: !process.env.CI },
})
