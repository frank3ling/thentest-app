<script lang="ts">
  interface Props {
    status: 'pending' | 'active' | 'inactive' | 'archived';
    label?: string;
  }
  const { status, label }: Props = $props();

  function statusLabel(s: string): string {
    const map: Record<string, string> = {
      pending: 'Pending',
      active: 'Active',
      inactive: 'Inactive',
      archived: 'Archived'
    }
    return map[s] || s
  }
</script>

<span class="status-badge status-{status}">{label ?? statusLabel(status)}</span>

<style>
  .status-badge {
    display: inline-block;
    font-size: var(--font-size-xs);
    font-weight: 600;
    padding: 3px 8px 3px 7px;
    border-radius: 3px;
    border-left: 3px solid currentColor;
    background: var(--color-surface);
    color: var(--color-text);
    border-top: 1px solid var(--color-border);
    border-right: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
    line-height: 1.2;
    vertical-align: middle;
  }

  .status-badge.status-pending {
    border-left-color: var(--color-warning);
    background: color-mix(in srgb, var(--color-warning) 12%, transparent);
    color: var(--color-status-pending-text);
  }
  .status-badge.status-active {
    border-left-color: var(--color-success);
    background: color-mix(in srgb, var(--color-success) 12%, transparent);
    color: var(--color-status-active-text);
  }
  .status-badge.status-inactive {
    border-left-color: var(--color-error);
    background: color-mix(in srgb, var(--color-error) 12%, transparent);
    color: var(--color-status-inactive-text);
  }
  .status-badge.status-archived {
    border-left-color: var(--color-neutral);
    background: color-mix(in srgb, var(--color-neutral) 12%, transparent);
    color: var(--color-status-archived-text);
  }
</style>
