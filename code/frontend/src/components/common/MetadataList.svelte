<script lang="ts">
  import { isSafeUrl } from '../../lib/url';

  interface MetadataItem {
    label: string;
    value?: string;
    href?: string;
    external?: boolean;
    isId?: boolean;
    onClick?: (e: MouseEvent) => void;
  }

  interface Props {
    items: MetadataItem[];
  }

  const { items }: Props = $props();
</script>

<div class="metadata-list">
  {#each items as item}
    {#if item.value || item.href}
      <div class="meta-item">
        <span class="meta-label">{item.label}</span>
        {#if item.href}
          {#if !isSafeUrl(item.href)}
            <span class="unsafe-val" title="Blocked unsafe URL scheme">⚠ {item.value || 'Unsafe URL'}</span>
          {:else if item.external}
            <a href={item.href} target="_blank" rel="noopener noreferrer" class="ref-link">
              <span>{item.value || item.href}</span>
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="external-icon"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
            </a>
          {:else}
            <a href={item.href} onclick={item.onClick} class="ref-link">
              {item.value || item.href}
            </a>
          {/if}
        {:else if item.isId}
          <span class="id-val">{item.value}</span>
        {:else}
          <span class="meta-val">{item.value}</span>
        {/if}
      </div>
    {/if}
  {/each}
</div>

<style>
  .metadata-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .meta-item {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    font-size: var(--font-size-sm);
    gap: var(--space-3);
    min-height: 20px;
    padding: 2px 0;
  }

  .meta-label {
    color: var(--color-text-muted);
    font-weight: 500;
    flex-shrink: 0;
  }

  .meta-val {
    color: var(--color-text);
    text-align: right;
    word-break: break-all;
  }

  .unsafe-val {
    color: var(--color-danger, #c0392b);
    text-align: right;
    word-break: break-all;
    font-style: italic;
  }

  .ref-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--color-primary-text);
    text-decoration: none;
    max-width: 180px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 150ms ease;
    font-weight: 500;
  }

  .ref-link:hover {
    color: var(--color-primary-text);
    text-decoration: underline;
  }

  .external-icon {
    flex-shrink: 0;
    opacity: 0.8;
  }

  .id-val {
    font-family: var(--font-mono);
    /* 11px + muted instead of 10px + disabled (~2:1) — IDs must stay legible. */
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    word-break: break-all;
    text-align: right;
  }
</style>
