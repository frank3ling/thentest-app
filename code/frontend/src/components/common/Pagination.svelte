<script lang="ts">
  import Button from './Button.svelte'

  interface Props {
    page: number
    totalPages: number
    total: number
    unit?: string // 'items', 'runs', 'entries', etc.
    scrollTargetSelector?: string // Selector of the container to scroll into view
    onchange: (page: number) => void
  }

  const {
    page,
    totalPages,
    total,
    unit = 'items',
    scrollTargetSelector,
    onchange
  }: Props = $props()

  function handlePageChange(newPage: number) {
    if (newPage < 1 || newPage > totalPages) return
    
    const prevPage = page
    onchange(newPage)

    // Smooth scroll target into view
    if (scrollTargetSelector) {
      const target = document.querySelector(scrollTargetSelector)
      if (target) {
        if (newPage < prevPage) {
          target.scrollIntoView({ block: 'end', behavior: 'smooth' })
        } else {
          target.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }
      }
    }
  }
</script>

{#if totalPages > 1}
  <div class="pagination-controls">
    <div class="pagination">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onclick={() => handlePageChange(page - 1)}
      >
        ← Prev
      </Button>
      <span class="page-info">
        Page {page} of {totalPages} · {total} {unit}
      </span>
      <Button
        variant="secondary"
        disabled={page >= totalPages}
        onclick={() => handlePageChange(page + 1)}
      >
        Next →
      </Button>
    </div>
  </div>
{/if}

<style>
  .pagination :global(button) {
    min-height: 44px;
    min-width: 44px;
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
</style>
