import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4973;

// The transcript alone in Astryx's ChatLayout (`main.tsx`), driven in a browser: no studio, no model.
export default defineConfig({
  testDir: here,
  testMatch: '*.spec.ts',
  forbidOnly: true,
  retries: 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: { baseURL: `http://localhost:${String(PORT)}` },
  webServer: {
    command: `npx vite --config ${path.join(here, 'vite.config.ts')} --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1200, height: 800 } },
    },
  ],
});
