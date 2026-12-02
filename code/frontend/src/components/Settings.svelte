<script lang="ts">
  import { parseRoute } from '../lib/router.svelte'
  import SettingsProfile from './SettingsProfile.svelte'
  import SettingsUsers from './SettingsUsers.svelte'
  import SettingsTokens from './SettingsTokens.svelte'

  const parsed = $derived(parseRoute())
  const activePage = $derived(parsed.param || 'profile')

</script>

<div class="settings-container">
  <div class="settings-content">
    {#if activePage === 'profile'}
      <SettingsProfile />
    {:else if activePage === 'users'}
      <SettingsUsers />
    {:else if activePage === 'tokens'}
      <SettingsTokens />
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
