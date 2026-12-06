import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: {
    ...devices['iPhone 14'],
    // Playwright's iPhone profile uses WebKit; Chromium is used here because it
    // runs headless on Linux. Viewport, touch and DPR still match the iPhone.
    browserName: 'chromium',
    baseURL: 'http://localhost:4173',
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
