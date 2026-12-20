import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5179', channel: process.env.PW_CHANNEL },
  webServer: [
    {
      command: 'node ../server/dist/src/server.js',
      port: 3019,
      env: { PORT: '3019' },
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5179 --strictPort --mode test',
      port: 5179,
      env: {
        VITE_SIGNAL_SERVER_URL: 'http://127.0.0.1:3019',
        VITE_STUN_URL: 'stun:127.0.0.1:3478',
        VITE_TURN_URL: 'turn:127.0.0.1:3478',
      },
    },
  ],
})
