<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    id?: string
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
    size?: 'default' | 'small'
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    onclick?: (e: MouseEvent) => void
    children?: Snippet
    [key: string]: any
  }

  const {
    id,
    variant = 'secondary',
    size = 'default',
    type = 'button',
    disabled = false,
    loading = false,
    onclick,
    children,
    ...rest
  }: Props = $props()

  function handleClick(e: MouseEvent) {
    if (disabled || loading) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (onclick) onclick(e)
  }
</script>

<button
  id={id}
  type={type}
  class="btn {variant}"
  class:small={size === 'small'}
  class:loading
  disabled={disabled || loading}
  onclick={handleClick}
  {...rest}
>
  {#if loading}
    <span class="spinner" aria-hidden="true"></span>
  {/if}
  <span class="btn-content" class:text-hidden={loading}>
    {#if children}
      {@render children()}
    {/if}
  </span>
</button>

<style>
  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    font-family: inherit;
    font-size: var(--font-size-sm);
    cursor: pointer;
    border: none;
    border-radius: var(--radius);
    padding: 8px 16px;
    font-weight: 600;
    transition: all 120ms cubic-bezier(0.4, 0, 0.2, 1);
    white-space: nowrap;
    text-decoration: none;
    outline: none;
  }

  button.small {
    padding: 6px 12px;
  }

  button:focus-visible {
    outline: 2px solid var(--color-primary-200);
    outline-offset: 2px;
  }

  button:active:not(:disabled) {
    transform: scale(0.98);
  }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    pointer-events: none;
  }

  /* Primary */
  button.primary {
    /* 650 instead of primary: white on --color-primary is only ~3.1:1; 650 gives 4.87:1 (WCAG AA). */
    background: var(--color-primary-650);
    color: var(--color-white);
  }
  button.primary:hover:not(:disabled) {
    background: var(--color-primary-700);
  }
  button.primary:active:not(:disabled) {
    background: var(--color-primary-800);
  }

  /* Secondary */
  button.secondary {
    background: transparent;
    border: 1px solid var(--color-border);
    color: var(--color-text);
  }
  button.secondary:hover:not(:disabled) {
    border-color: var(--color-primary);
    color: var(--color-primary-text);
  }
  button.secondary:active:not(:disabled) {
    border-color: var(--color-primary-700);
    background: color-mix(in srgb, var(--color-white) 2%, transparent);
  }

  /* Danger */
  button.danger {
    background: transparent;
    border: 1px solid var(--color-error);
    color: var(--color-error-text);
  }
  button.danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
  }
  button.danger:active:not(:disabled) {
    background: color-mix(in srgb, var(--color-error) 20%, transparent);
  }

  /* Ghost */
  button.ghost {
    background: transparent;
    color: var(--color-text-muted);
    padding-left: var(--space-2);
    padding-right: var(--space-2);
  }
  button.ghost:hover:not(:disabled) {
    color: var(--color-text);
    background: var(--color-surface-raised);
  }

  /* Spinner */
  .spinner {
    position: absolute;
    width: 14px;
    height: 14px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  .btn-content {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    transition: opacity 120ms ease;
  }

  .text-hidden {
    opacity: 0;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
