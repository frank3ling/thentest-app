<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    children?: Snippet
  }

  const { children }: Props = $props()
</script>

<div class="filters-bar">
  {#if children}
    {@render children()}
  {/if}
</div>

<style>
  .filters-bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    margin-bottom: var(--space-6);
    flex-wrap: wrap;
    background: color-mix(in srgb, var(--color-white) 2%, transparent);
    border: 1px solid var(--color-border);
  }
</style>
