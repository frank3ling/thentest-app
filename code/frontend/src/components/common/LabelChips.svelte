<script lang="ts">
  // Label chips of a table row (REQ-UI-072): at most three shown, the rest as "+N"; a click
  // filters by that label. Shared by InvariantList ("chip") and ProtocolList ("badge"), which
  // keep their own look and text (PR-125).
  import { describeHidden, visibleLabels } from '../../lib/labels'

  interface Props {
    labels: Record<string, string> | null | undefined
    activeKey: string
    activeValue: string
    onselect: (key: string, value: string) => void
    variant: 'chip' | 'badge'
  }

  const { labels, activeKey, activeValue, onselect, variant }: Props = $props()

  const lbl = $derived(visibleLabels(labels, activeKey, activeValue))

  function truncate(str: string, len: number): string {
    if (str.length <= len) return str
    return str.slice(0, len) + '...'
  }

  function text(key: string, value: string): string {
    return variant === 'chip' ? `${key}${value ? `=${value}` : ''}` : `${key}:${truncate(value, 15)}`
  }
</script>

<div class="labels-list" class:badge-list={variant === 'badge'}>
  {#each lbl.shown as [key, value]}
    <button
      class={variant === 'chip' ? 'label-chip' : 'label-badge'}
      class:active={activeKey === key && activeValue === value}
      onclick={(e) => { e.stopPropagation(); onselect(key, value) }}
      title="Filter by label {key}:{value}"
    >
      {text(key, value)}
    </button>
  {/each}
  {#if lbl.hidden.length > 0}
    <!-- aria-label on a role-less span is not announced: the symbol is hidden, the text is for
         screen readers only (F-FE-084 pattern). -->
    <span class="label-more" title={describeHidden(lbl.hidden)} aria-hidden="true">+{lbl.hidden.length}</span>
    <span class="sr-only">{lbl.hidden.length} more labels: {describeHidden(lbl.hidden)}</span>
  {/if}
</div>

<style>
  .labels-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .labels-list.badge-list {
    max-width: 100%;
  }

  /* InvariantList */
  .label-chip {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
    /* Tappable filter control — enlarge hit area without exploding row height. */
    padding: 6px 10px;
    border-radius: 3px;
    cursor: pointer;
    transition: all 120ms ease;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
    display: inline-block;
    /* Keep the label filter chips clickable above the row overlay. */
    position: relative;
    z-index: 1;
  }

  .label-chip:hover {
    color: var(--color-text);
    border-color: color-mix(in srgb, var(--color-white) 20%, transparent);
    background: var(--color-surface-hover, color-mix(in srgb, var(--color-white) 5%, transparent));
  }

  /* ProtocolList */
  .label-badge {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
    /* Tappable filter control — enlarge hit area without exploding row height. */
    padding: 6px 10px;
    border-radius: 3px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    transition: all 120ms ease;
    /* Keep the label filter badges clickable above the row overlay. */
    position: relative;
    z-index: 1;
  }

  .label-badge:hover {
    border-color: var(--color-primary);
    color: var(--color-primary-text);
  }

  .label-chip.active,
  .label-badge.active {
    background: color-mix(in srgb, var(--color-primary) 15%, transparent);
    color: var(--color-primary-text);
    border-color: color-mix(in srgb, var(--color-primary) 30%, transparent);
  }

  /* "+N" summary of labels beyond the first three (REQ-UI-072): informative, not a filter. */
  .label-more {
    display: inline-flex;
    align-items: center;
    padding: 6px 8px;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-border);
    border-radius: 3px;
    cursor: help;
  }
</style>
