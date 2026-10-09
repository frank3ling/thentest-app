<script lang="ts">
  import { login, getSessionExpiredHint, clearSessionExpiredHint } from '../lib/auth.svelte'
  import { navigate } from '../lib/router.svelte'
  import PasswordInput from './PasswordInput.svelte'

  let email = $state('')
  let password = $state('')
  let error = $state('')
  let retrySeconds = $state(0)
  let loading = $state(false)
  let retryInterval: ReturnType<typeof setInterval> | undefined

  const sessionExpired = $derived(getSessionExpiredHint())

  $effect(() => {
    return () => {
      if (retryInterval) clearInterval(retryInterval)
    }
  })

  function formatWait(seconds: number): string {
    if (seconds >= 60) {
      const mins = Math.ceil(seconds / 60)
      return `${mins} minute${mins > 1 ? 's' : ''}`
    }
    return `${seconds} seconds`
  }

  async function handleSubmit(e: Event) {
    e.preventDefault()
    error = ''
    clearSessionExpiredHint()
    loading = true

    try {
      await login(email, password)
      // currentPath can still be '/login' (e.g. reached via a direct link,
      // not the '/' default) — the authenticated layout has no route
      // handling for 'login' itself, so without this the user would land
      // on the generic "Coming soon." fallback (F-FE-059).
      navigate('/dashboard')
    } catch (err: any) {
      if (err.status === 423 && err.retryAfter) {
        retrySeconds = err.retryAfter
        error = `Account locked. Try again in ${formatWait(retrySeconds)}.`
        startCountdown()
      } else {
        error = err.message || 'Login failed'
      }
    } finally {
      loading = false
    }
  }

  function startCountdown() {
    if (retryInterval) clearInterval(retryInterval)
    retryInterval = setInterval(() => {
      retrySeconds--
      if (retrySeconds > 0) {
        error = `Account locked. Try again in ${formatWait(retrySeconds)}.`
      } else {
        error = ''
        clearInterval(retryInterval)
        retryInterval = undefined
      }
    }, 1000)
  }
</script>

<div class="login-container">
  <div class="login-card">
    <h1>ThenTest</h1>
    <p class="subtitle">Sign in to continue</p>

    {#if sessionExpired}
      <div class="notice" role="alert">Session expired. Please sign in again.</div>
    {/if}

    <form onsubmit={handleSubmit}>
      <div class="field">
        <label for="email">Email</label>
        <input
          id="email"
          type="email"
          bind:value={email}
          required
          autocomplete="email"
          disabled={loading}
        />
      </div>

      <div class="field">
        <label for="password">Password</label>
        <PasswordInput
          id="password"
          bind:value={password}
          required
          autocomplete="current-password"
          disabled={loading}
        />
      </div>

      {#if error}
        <div class="error" role="alert" aria-live="polite">{error}</div>
      {/if}

      <button type="submit" class="primary full-width" disabled={loading || retrySeconds > 0}>
        {loading ? 'Signing in...' : 'Sign in'}
      </button>
    </form>

    <p class="forgot-hint">Forgot your password? Contact your administrator.</p>
  </div>
</div>

<style>
  .login-container {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    padding: var(--space-4);
  }

  .login-card {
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

  .notice {
    font-size: var(--font-size-sm);
    color: var(--color-warning);
    padding: var(--space-2) var(--space-3);
    background: color-mix(in srgb, var(--color-warning) 10%, transparent);
    border-radius: var(--radius);
    margin-bottom: var(--space-4);
  }

  .full-width {
    width: 100%;
    padding: var(--space-3) var(--space-4);
  }

  .forgot-hint {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    text-align: center;
    margin-top: var(--space-4);
  }
</style>
