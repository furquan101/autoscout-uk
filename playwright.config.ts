import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
dotenv.config();

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 2 : 4, // Run 4 workers in parallel locally
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results.json' }]
  ],
  timeout: 45000, // 45 seconds per test
  use: {
    baseURL: 'http://127.0.0.1:5191',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15000,
  },

  projects: [
    // Mobile devices for budget testing
    {
      name: 'iPhone 13 Pro',
      use: {
        ...devices['iPhone 13 Pro'],
        viewport: { width: 375, height: 812 },
      },
    },
    {
      name: 'iPhone 14 Pro',
      use: {
        ...devices['iPhone 14 Pro'],
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: 'Samsung Galaxy S21',
      use: {
        ...devices['Galaxy S21'],
        viewport: { width: 393, height: 851 },
      },
    },
    {
      name: 'iPhone SE',
      use: {
        ...devices['iPhone SE'],
        viewport: { width: 375, height: 667 },
      },
    },
    // Desktop for comparison
    {
      name: 'Desktop Chrome',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: [
    {
      command: 'PORT=3001 npm --prefix backend start',
      url: 'http://127.0.0.1:3001/health',
      reuseExistingServer: true,
      timeout: 120000,
    },
    {
      command: 'VITE_E2E=1 VITE_BACKEND_URL=http://127.0.0.1:3001/api npm run dev -- --host 127.0.0.1 --port 5191',
      url: 'http://127.0.0.1:5191',
      reuseExistingServer: true,
      timeout: 120000,
    },
  ],
});
