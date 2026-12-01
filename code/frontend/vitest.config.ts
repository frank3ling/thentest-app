import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    conditions: ['browser'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.ts'],
    setupFiles: ['./src/vitest-setup.ts'],
    // a11y-contrast.test.ts reads the colour tokens from global.css (?raw is empty otherwise).
    css: { include: [/global\.css/] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'src/**/*.svelte'],
      exclude: [
        'src/main.ts',
        'src/vitest-setup.ts',
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        // Components and libraries that are verified via Playwright E2E tests
        'src/App.svelte',
        'src/components/Dashboard.svelte',
        'src/components/ProtocolList.svelte',
        'src/components/InvariantList.svelte',
        'src/components/InvariantDetail.svelte',
        'src/components/InvariantEditor.svelte',
        'src/components/Settings.svelte',
        'src/components/SettingsProfile.svelte',
        'src/components/SettingsTokens.svelte',
        'src/components/SettingsUsers.svelte',
        'src/components/Login.svelte',
        'src/components/Invite.svelte',
        'src/components/ResetPassword.svelte',
        'src/components/ProfileMenu.svelte',
        'src/lib/api.ts',
        'src/lib/auth.svelte.ts',
        'src/lib/admin.ts',
        'src/lib/activity.ts',
        'src/lib/router.svelte.ts',
        'src/lib/types.ts',
        'src/lib/invariants.ts',
        'src/lib/invariant-markdown.ts',
        'src/components/ProtocolDetail.svelte',
        'src/components/common/**/*.svelte',
        'src/components/Sidebar.svelte',
        'src/components/NotFound.svelte',
      ],
      reporter: ['text', 'text-summary'],
      thresholds: {
        branches: 80,
      },
    },
  },
})
