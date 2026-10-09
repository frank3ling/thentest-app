<script lang="ts">
  import { navigate } from '../lib/router.svelte';
  import Button from './common/Button.svelte';
</script>

<div class="not-found-container">
  <div class="card">
    <div class="icon-wrap">
      <span class="warning-icon">?</span>
    </div>
    <h1>404</h1>
    <h2>Page Not Found</h2>
    <p>The page you are looking for does not exist or has been moved.</p>
    <div class="action-wrap">
      <Button onclick={() => navigate('/dashboard')}>Go to Dashboard</Button>
    </div>
  </div>
</div>

<style>
  .not-found-container {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: calc(100vh - 100px);
    width: 100%;
    padding: var(--space-4);
  }

  .card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-8) var(--space-6);
    max-width: 480px;
    width: 100%;
    text-align: center;
    box-shadow: 0 8px 32px color-mix(in srgb, var(--color-black) 24%, transparent);
  }

  .icon-wrap {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--color-primary) 10%, transparent);
    color: var(--color-primary-text);
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0 auto var(--space-4) auto;
  }

  .warning-icon {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  h1 {
    font-size: 4rem;
    margin: 0;
    line-height: 1;
    color: var(--color-primary-text);
    font-weight: 800;
  }

  h2 {
    font-size: var(--font-size-xl);
    margin: var(--space-2) 0;
    color: var(--color-text);
  }

  p {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    margin-bottom: var(--space-6);
  }

  .action-wrap {
    display: flex;
    justify-content: center;
  }
</style>
