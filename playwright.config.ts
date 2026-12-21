import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';

// Uses a locally cached Chromium when present (no browser download needed in this dev container).
const cached = `${homedir()}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`;
const executablePath = process.env.PW_CHROMIUM ?? (existsSync(cached) ? cached : undefined);

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  // A saved cookie choice, so the cookie banner never covers what a test clicks (e2e/legal.spec.ts tests the banner).
  use: { baseURL: 'http://localhost:5174', launchOptions: { executablePath }, storageState: 'e2e/fixtures/cookie-choice.json' },
  // Dev server without Supabase + VITE_LOCAL_TEST=1 = empty local test workspace (no sample data, nothing saved).
  webServer: [
    { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true, timeout: 60_000, env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_LOCAL_TEST: '1' } },
    // Sign-in pages with a made-up Supabase address; e2e/auth.spec.ts answers every request to it.
    { command: 'npx vite --port 5175 --strictPort --bypass-lock', url: 'http://localhost:5175', reuseExistingServer: true, timeout: 60_000, env: { DEV_CACHE_DIR: 'node_modules/.vite-auth-tests', VITE_SUPABASE_URL: 'https://fake.supabase.test', VITE_SUPABASE_ANON_KEY: 'anon-test', VITE_LOCAL_TEST: '' } },
  ],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});
