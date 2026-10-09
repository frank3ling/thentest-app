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
    border-left-color: #fbbf24;
    background: rgba(251, 191, 36, 0.12);
    color: #fde047;
  }
  .status-badge.status-active {
    border-left-color: #34d399;
    background: rgba(52, 211, 153, 0.12);
    color: #a7f3d0;
  }
  .status-badge.status-inactive {
    border-left-color: #f87171;
    background: rgba(248, 113, 113, 0.12);
    color: #fca5a5;
  }
  .status-badge.status-archived {
    border-left-color: #a1a1aa;
    background: rgba(161, 161, 170, 0.12);
    color: #e4e4e7;
  }
</style>
