import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Playwright points this at its own test API (see playwright.config.ts)
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
    },
  },
})
