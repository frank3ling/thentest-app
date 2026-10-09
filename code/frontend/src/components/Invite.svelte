<script lang="ts">
  import { redeemInvite, checkInvite } from '../lib/auth.svelte'
  import { navigate } from '../lib/router.svelte'
  import PasswordInput from './PasswordInput.svelte'

  interface Props {
    token: string
  }

  let { token }: Props = $props()

  let email = $state('')
  let isBootstrap = $state(false)
  let checking = $state(true)
  let password = $state('')
  let confirmPassword = $state('')
  let error = $state('')
  let success = $state(false)
  let loading = $state(false)

  $effect(() => {
    checkInvite(token)
      .then((res) => {
        email = res.email
        isBootstrap = res.isBootstrap
        checking = false
      })
      .catch((err) => {
        if (err.status === 410) {
          error = 'Invitation expired or already redeemed.'
        } else {
          error = err.message || 'Failed to verify invitation.'
        }
        checking = false
      })
  })

  async function handleSubmit(e: Event) {
    e.preventDefault()
    error = ''

    if (isBootstrap && !email) {
      error = 'Email is required.'
      return
    }

    if (password.length < 10) {
      error = 'Password must be at least 10 characters.'
      return
    }

    if (password !== confirmPassword) {
      error = 'Passwords do not match.'
      return
    }

    loading = true
    try {
      await redeemInvite(token, password, isBootstrap ? email : undefined)
      success = true
    } catch (err: any) {
      if (err.status === 410) {
        error = 'Invitation expired or already redeemed.'
      } else {
        error = err.message || 'Failed to set password.'
      }
    } finally {
      loading = false
    }
  }
</script>

<div class="auth-container">
  <div class="auth-card">
    <h1>Set your password</h1>
    <p class="subtitle">You've been invited to ThenTest.</p>

    {#if checking}
      <p class="subtitle">Verifying invitation...</p>
    {:else}
      {#if success}
        <div class="success" role="alert">
          Password set successfully. <a href="/login" onclick={(e) => { e.preventDefault(); navigate('/login') }}>Sign in now →</a>
        </div>
      {:else}
        {#if error && !password}
          <div class="error" role="alert">{error}</div>
        {:else}
          <form onsubmit={handleSubmit}>
            <input type="hidden" autocomplete="username" value={email} />
            
            {#if isBootstrap}
              <div class="field">
                <label for="email">Admin Email Address</label>
                <input
                  id="email"
                  type="email"
                  bind:value={email}
                  required
                  placeholder="email@example.com"
                  disabled={loading}
                />
                <span class="hint">Your custom email address for the administrator account.</span>
              </div>
            {/if}

            <div class="field">
              <label for="password">Password</label>
              <PasswordInput
                id="password"
                bind:value={password}
                required
                minlength={10}
                autocomplete="new-password"
                disabled={loading}
              />
              <span class="hint">Minimum 10 characters</span>
            </div>

            <div class="field">
              <label for="confirm">Confirm password</label>
              <PasswordInput
                id="confirm"
                bind:value={confirmPassword}
                required
                minlength={10}
                autocomplete="new-password"
                disabled={loading}
              />
            </div>

            {#if error}
              <div class="error" role="alert" aria-live="polite">{error}</div>
            {/if}

            <button type="submit" class="primary full-width" disabled={loading}>
              {loading ? 'Setting password...' : 'Set password'}
            </button>
          </form>
        {/if}
        <div class="auth-footer">
          <a href="/login" onclick={(e) => { e.preventDefault(); navigate('/login') }} class="back-link">
            ← Back to Login
          </a>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .auth-container {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    padding: var(--space-4);
  }

  .auth-card {
    width: 100%;
    max-width: 380px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-8);
  }

  h1 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    margin-bottom: var(--space-1);
  }

  .subtitle {
    color: var(--color-text-muted);
    margin-bottom: var(--space-6);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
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

  .error {
    font-size: var(--font-size-sm);
    color: var(--color-error-text);
    padding: var(--space-2) var(--space-3);
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    border-radius: var(--radius);
  }

  .success {
    font-size: var(--font-size-sm);
    color: var(--color-success);
    padding: var(--space-3) var(--space-4);
    background: color-mix(in srgb, var(--color-success) 10%, transparent);
    border-radius: var(--radius);
  }

  .success a {
    color: var(--color-success);
    font-weight: 600;
  }

  .full-width {
    width: 100%;
    padding: var(--space-3) var(--space-4);
  }

  .hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .auth-footer {
    margin-top: var(--space-6);
    text-align: center;
  }

  .back-link {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-decoration: none;
    transition: color 150ms ease;
  }

  .back-link:hover {
    color: var(--color-text);
  }
</style>
