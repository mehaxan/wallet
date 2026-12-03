import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end smoke test against a running server with an EMPTY database:
 *   docker compose up -d db && pnpm nx build api web
 *   SETUP_TOKEN=e2e-token WEB_DIST=dist/apps/web/browser node dist/apps/api/main.js
 *   E2E_SETUP_TOKEN=e2e-token pnpm exec playwright test
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 1,
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:3000', ...devices['Pixel 7'], serviceWorkers: 'block', trace: 'retain-on-failure' },
});
