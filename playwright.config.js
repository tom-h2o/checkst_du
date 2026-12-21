// Browser-Tests: starten den Dev-Server mit einer Test-Datenbank im Arbeitsspeicher.
// Die leeren Werte uebersteuern .env.local - die Tests duerfen nie die echte
// Datenbank, Claude oder Push erreichen.
import { defineConfig, devices } from '@playwright/test'

const PORT = 5198

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1, // alle Tests teilen sich eine Test-Datenbank
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'Handy', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: '',
      MOCK_USERS: 'Tom:APP-PASSWORT,Anna:anna-code-1,Ben:ben-code-1',
      APP_PASSWORD: 'geheim',
      GOOGLE_SERVICE_ACCOUNT_JSON: '',
      GOOGLE_SHEET_ID: '',
      ANTHROPIC_API_KEY: '',
      BLOB_READ_WRITE_TOKEN: '',
      BLOB_STORE_ID: '',
      VAPID_PUBLIC_KEY: '',
      VAPID_PRIVATE_KEY: '',
    },
  },
})
