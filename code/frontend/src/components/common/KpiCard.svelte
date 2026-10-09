<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    title: string
    value: string | number
    variant?: 'neutral' | 'success' | 'warning' | 'danger'
    icon?: Snippet
    onclick?: (e: MouseEvent) => void
  }

  const {
    title,
    value,
    variant = 'neutral',
    icon,
    onclick
  }: Props = $props()
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svelte:element 
  this={onclick ? 'button' : 'div'}
  type={onclick ? 'button' : undefined}
  class="kpi-card {variant}"
  class:interactive={!!onclick}
  onclick={onclick}
>
  <div class="kpi-title">{title}</div>
  <div class="kpi-body">
    {#if icon}
      <div class="kpi-icon">
        {@render icon()}
      </div>
    {/if}
    <div class="kpi-value">{value}</div>
  </div>
</svelte:element>

<style>
  .kpi-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-4) var(--space-8);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: 100%;
    transition: all 150ms cubic-bezier(0.4, 0, 0.2, 1);
    text-align: left;
    color: inherit;
    font-family: inherit;
    font-size: inherit;
    line-height: inherit;
  }

  /* Reset button specific default styles */
  button.kpi-card {
    cursor: pointer;
    outline: none;
  }

  button.kpi-card:focus-visible {
    outline: 2px solid var(--color-primary-200);
    outline-offset: 2px;
  }

  .kpi-card.interactive:hover {
    background: var(--color-surface-raised);
    border-color: color-mix(in srgb, var(--color-white) 12%, transparent);
  }

  .kpi-title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .kpi-body {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .kpi-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--color-white) 3%, transparent);
    color: var(--color-text-muted);
  }

  /* Make SVGs behave nicely in the icon container */
  .kpi-icon :global(svg) {
    width: 20px;
    height: 20px;
  }

  .kpi-value {
    font-size: var(--font-size-2xl);
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.1;
  }

  /* Variant-specific adjustments */
  .kpi-card.success {
    border-color: color-mix(in srgb, var(--color-success) 20%, transparent);
  }
  .kpi-card.success .kpi-icon {
    color: var(--color-success);
    background: color-mix(in srgb, var(--color-success) 8%, transparent);
  }
  .kpi-card.success:hover {
    border-color: color-mix(in srgb, var(--color-success) 35%, transparent);
  }

  .kpi-card.warning {
    border-color: color-mix(in srgb, var(--color-warning) 20%, transparent);
  }
  .kpi-card.warning .kpi-icon {
    color: var(--color-warning);
    background: color-mix(in srgb, var(--color-warning) 8%, transparent);
  }
  .kpi-card.warning:hover {
    border-color: color-mix(in srgb, var(--color-warning) 35%, transparent);
  }

  .kpi-card.danger {
    border-color: color-mix(in srgb, var(--color-error) 20%, transparent);
  }
  .kpi-card.danger .kpi-icon {
    color: var(--color-error-text);
    background: color-mix(in srgb, var(--color-error) 8%, transparent);
  }
  .kpi-card.danger:hover {
    border-color: color-mix(in srgb, var(--color-error) 35%, transparent);
  }
</style>
