<script lang="ts">
  import { changePassword } from '../lib/auth.svelte'
  import PasswordInput from './PasswordInput.svelte'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import InlineBanner from './common/InlineBanner.svelte'

  let currentPassword = $state('')
  let newPassword = $state('')
  let confirmPassword = $state('')
  // Errors that belong to one field sit under that field (REQ-A11Y-012, F-FE-089);
  // only errors without a field (server/network) use the banner above the button.
  type Field = 'current' | 'new' | 'confirm'
  let fieldError = $state<{ field: Field; message: string } | null>(null)
  let error = $state('')
  let success = $state(false)
  let loading = $state(false)

  async function handleSubmit(e: Event) {
    e.preventDefault()
    error = ''
    fieldError = null
    success = false

    if (newPassword.length < 10) {
      fieldError = { field: 'new', message: 'New password must be at least 10 characters.' }
      return
    }

    if (newPassword !== confirmPassword) {
      fieldError = { field: 'confirm', message: 'Passwords do not match.' }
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
        fieldError = { field: 'current', message: 'Current password is incorrect.' }
      } else {
        error = err.message || 'Failed to change password.'
      }
    } finally {
      loading = false
    }
  }
</script>

<section>
  <h2>Password</h2>
  <div class="header-info">
    <p class="hint">Change the password you use to sign in.</p>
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
            describedby={fieldError?.field === 'current' ? 'current-password-error' : undefined}
            invalid={fieldError?.field === 'current'}
          />
          {#if fieldError?.field === 'current'}
            <span id="current-password-error" class="field-error" role="alert">{fieldError.message}</span>
          {/if}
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
            describedby={fieldError?.field === 'new' ? 'new-password-hint new-password-error' : 'new-password-hint'}
            invalid={fieldError?.field === 'new'}
          />
          <span id="new-password-hint" class="hint">Minimum 10 characters</span>
          {#if fieldError?.field === 'new'}
            <span id="new-password-error" class="field-error" role="alert">{fieldError.message}</span>
          {/if}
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
            describedby={fieldError?.field === 'confirm' ? 'confirm-password-error' : undefined}
            invalid={fieldError?.field === 'confirm'}
          />
          {#if fieldError?.field === 'confirm'}
            <span id="confirm-password-error" class="field-error" role="alert">{fieldError.message}</span>
          {/if}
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

  .field-error {
    font-size: var(--font-size-sm);
    color: var(--color-error-text);
  }
</style>
