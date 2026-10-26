import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// WEB_PORT / API_PORT let the dev server and its API proxy move off the defaults when another
// project already uses 5173 or 3000 (e.g. E2E runs, see playwright.config.ts).
const webPort = Number(process.env.WEB_PORT) || 5173
const apiTarget = `http://localhost:${Number(process.env.API_PORT) || 3000}`

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: webPort,
    // Fail instead of silently moving to the next port — the proxy and E2E baseURL assume this one.
    strictPort: true,
    proxy: {
      '/api': apiTarget,
      '/mcp': apiTarget,
    },
  },
})
