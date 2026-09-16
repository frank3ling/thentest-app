<script lang="ts">
  import { parseRoute, navigate } from '../lib/router.svelte'
  import SettingsProfile from './SettingsProfile.svelte'
  import SettingsUsers from './SettingsUsers.svelte'
  import SettingsTokens from './SettingsTokens.svelte'
  import SettingsLicense from './SettingsLicense.svelte'

  const parsed = $derived(parseRoute())
  const activePage = $derived(parsed.param || 'profile')

  const navItems = [
    { id: 'profile', label: 'Profile', href: '/settings/profile', icon: 'profile' },
    { id: 'users', label: 'Users', href: '/settings/users', icon: 'users' },
    { id: 'tokens', label: 'API keys', href: '/settings/tokens', icon: 'tokens' },
    { id: 'license', label: 'License', href: '/settings/license', icon: 'license' },
  ]
</script>

<div class="settings-container">
  <div class="settings-content">
    {#if activePage === 'profile'}
      <SettingsProfile />
    {:else if activePage === 'users'}
      <SettingsUsers />
    {:else if activePage === 'tokens'}
      <SettingsTokens />
    {:else if activePage === 'license'}
      <SettingsLicense />
    {:else}
      <SettingsProfile />
    {/if}
  </div>
</div>

<style>
  .settings-container {
    max-width: 1280px;
    margin: 0 auto;
    width: 100%;
    padding: var(--space-6) var(--space-4);
  }

  .settings-content {
    width: 100%;
  }
</style>
