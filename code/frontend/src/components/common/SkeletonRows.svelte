<script lang="ts">
  // Loading placeholder rows for the list tables (PR-125). The table and its header stay in the
  // list component (they set the column widths); this renders the <tbody>. `variant` keeps the
  // cell spacing each list had before.
  type Cell = 'short' | 'result' | 'badge' | 'title' | 'labels'

  interface Props {
    cells: Array<{ kind: Cell; class?: string }>
    variant: 'invariant' | 'protocol'
    rows?: number
  }

  const { cells, variant, rows = 5 }: Props = $props()
</script>

<tbody>
  {#each Array(rows) as _}
    <tr class="skeleton-row" class:protocol={variant === 'protocol'}>
      {#each cells as cell}
        <td class={cell.class}>
          {#if cell.kind === 'short'}
            <div class="skeleton-bar skeleton-text-short"></div>
          {:else if cell.kind === 'result'}
            <div class="skeleton-result-wrapper">
              <div class="skeleton-bar skeleton-circle"></div>
              <div class="skeleton-bar skeleton-text-short"></div>
            </div>
          {:else if cell.kind === 'badge'}
            <div class="skeleton-bar skeleton-badge"></div>
          {:else if cell.kind === 'title'}
            <div class="skeleton-bar skeleton-text"></div>
            <div class="skeleton-bar skeleton-text-desc"></div>
          {:else}
            <div class="skeleton-labels">
              <div class="skeleton-bar skeleton-label-chip"></div>
              <div class="skeleton-bar skeleton-label-chip"></div>
            </div>
          {/if}
        </td>
      {/each}
    </tr>
  {/each}
</tbody>

<style>
  .skeleton-row td {
    padding: var(--space-4) var(--space-3);
    vertical-align: middle;
  }
  .skeleton-row.protocol td {
    padding: var(--space-3);
    vertical-align: top;
  }
  .skeleton-bar {
    background: linear-gradient(90deg, var(--color-surface) 25%, var(--color-surface-raised) 50%, var(--color-surface) 75%);
    background-size: 200% 100%;
    animation: loading-skeleton 1.5s infinite linear;
    border-radius: var(--radius-sm, 3px);
  }
  .skeleton-result-wrapper {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .skeleton-circle {
    width: 20px;
    height: 20px;
    border-radius: 50%;
  }
  .skeleton-text {
    width: 60%;
    height: 16px;
  }
  .skeleton-text-desc {
    width: 40%;
    margin-top: var(--space-2);
    height: 12px;
  }
  .skeleton-text-short {
    width: 80px;
    height: 16px;
  }
  .skeleton-badge {
    width: 65px;
    height: 20px;
    border-radius: 3px;
  }
  .skeleton-labels {
    display: flex;
    gap: var(--space-1);
  }
  .skeleton-label-chip {
    width: 50px;
    height: 18px;
    border-radius: 3px;
  }
  @keyframes loading-skeleton {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }
</style>
