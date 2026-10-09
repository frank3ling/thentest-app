<script lang="ts">
  import { onDestroy } from 'svelte'

  interface Props {
    type: 'success' | 'error' | 'warning' | 'info'
    message: string
    autoDismiss?: boolean
    onDismiss?: () => void
  }

  const {
    type,
    message,
    autoDismiss = type === 'success',
    onDismiss,
  }: Props = $props()

  let visible = $state(true)
  let timerId: ReturnType<typeof setTimeout> | null = null

  function dismiss() {
    visible = false
    if (onDismiss) onDismiss()
  }

  $effect(() => {
    // Reset state when message changes
    // eslint-disable-next-line no-unused-expressions
    message;
    visible = true

    if (autoDismiss) {
      if (timerId) clearTimeout(timerId)
      timerId = setTimeout(() => {
        dismiss()
      }, 4000)
    }

    return () => {
      if (timerId) clearTimeout(timerId)
    }
  })

  onDestroy(() => {
    if (timerId) clearTimeout(timerId)
  })
</script>

{#if visible && message}
  <div
    class="banner {type}"
    role={type === 'error' || type === 'warning' ? 'alert' : 'status'}
    aria-live="polite"
  >
    <span class="message-text">{message}</span>
    <button
      class="close-btn"
      onclick={dismiss}
      aria-label="Dismiss message"
    >
      &times;
    </button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    font-size: var(--font-size-sm);
    font-weight: 500;
    line-height: 1.4;
    width: 100%;
    margin-bottom: var(--space-4);
    border-left: 4px solid currentColor;
    background: var(--color-surface);
  }

  .message-text {
    flex: 1;
  }

  /* Success */
  .banner.success {
    background: color-mix(in srgb, var(--color-success) 10%, transparent);
    color: var(--color-success);
  }

  /* Error */
  .banner.error {
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    color: var(--color-error-text);
  }

  /* Warning */
  .banner.warning {
    background: color-mix(in srgb, var(--color-warning) 10%, transparent);
    color: var(--color-warning);
  }

  /* Info */
  .banner.info {
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    color: var(--color-secondary-text);
  }

  .close-btn {
    background: transparent;
    border: none;
    padding: 0;
    color: inherit;
    font-size: var(--font-size-lg);
    line-height: 1;
    cursor: pointer;
    opacity: 0.6;
    transition: opacity 120ms ease;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
  }

  .close-btn:hover {
    opacity: 1;
    background: color-mix(in srgb, var(--color-white) 5%, transparent);
  }
</style>
