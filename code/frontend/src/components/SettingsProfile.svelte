<script lang="ts">
  import { changePassword } from '../lib/auth.svelte'
  import PasswordInput from './PasswordInput.svelte'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import InlineBanner from './common/InlineBanner.svelte'

  let currentPassword = $state('')
  let newPassword = $state('')
  let confirmPassword = $state('')
  let error = $state('')
  let success = $state(false)
  let loading = $state(false)

  async function handleSubmit(e: Event) {
    e.preventDefault()
    error = ''
    success = false

    if (newPassword.length < 10) {
      error = 'New password must be at least 10 characters.'
      return
    }

    if (newPassword !== confirmPassword) {
      error = 'Passwords do not match.'
      return
    }

    loading = true
    try {
      await changePassword(currentPassword, newPassword)
      success = true
      currentPassword = ''
      newPassword = ''
      confirmPassword = ''
    } catch (err: any) {
      if (err.status === 401) {
        error = 'Current password is incorrect.'
      } else {
        error = err.message || 'Failed to change password.'
      }
    } finally {
      loading = false
    }
  }
</script>

<section>
  <h2>Profile</h2>
  <div class="header-info">
    <p class="hint">Manage your personal account details, email, and password.</p>
  </div>

  <div class="panel-container">
    <Panel padding="var(--space-6)">
      {#snippet header()}
        <h3>Change password</h3>
      {/snippet}

      {#if success}
        <InlineBanner type="success" message="Password changed successfully." />
      {/if}

      <form onsubmit={handleSubmit}>
        <div class="field">
          <label for="current-password">Current password</label>
          <PasswordInput
            id="current-password"
            bind:value={currentPassword}
            required
            autocomplete="current-password"
            disabled={loading}
          />
        </div>

        <div class="field">
          <label for="new-password">New password</label>
          <PasswordInput
            id="new-password"
            bind:value={newPassword}
            required
            minlength={10}
            autocomplete="new-password"
            disabled={loading}
          />
          <span class="hint">Minimum 10 characters</span>
        </div>

        <div class="field">
          <label for="confirm-password">Confirm new password</label>
          <PasswordInput
            id="confirm-password"
            bind:value={confirmPassword}
            required
            minlength={10}
            autocomplete="new-password"
            disabled={loading}
          />
        </div>

        {#if error}
          <InlineBanner type="error" message={error} />
        {/if}

        <Button type="submit" variant="primary" loading={loading}>
          Change password
        </Button>
      </form>
    </Panel>
  </div>
</section>

<style>
  h2 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .header-info {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-4);
    margin-bottom: var(--space-6);
  }

  .hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin: 0;
  }

  h3 {
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .panel-container {
    max-width: 440px;
    width: 100%;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin-top: var(--space-4);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  label {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text-muted);
  }

  .hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    margin-top: var(--space-1);
  }
</style>
