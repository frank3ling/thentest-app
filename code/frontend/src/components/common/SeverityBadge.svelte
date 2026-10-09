<script lang="ts">
  interface Props {
    severity: 'critical' | 'high' | 'medium' | 'low';
  }
  const { severity }: Props = $props();

  function severityLabel(s: string): string {
    const map: Record<string, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }
    return map[s] || s
  }
</script>

<span class="severity-badge severity-{severity}">{severityLabel(severity)}</span>

<style>
  .severity-badge {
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

  .severity-badge.severity-critical {
    border-left-color: #dc2626;
    background: rgba(220, 38, 38, 0.12);
    color: #fca5a5;
  }
  .severity-badge.severity-high {
    border-left-color: #ea580c;
    background: rgba(234, 88, 12, 0.15);
    color: #fed7aa;
  }
  .severity-badge.severity-medium {
    border-left-color: #ca8a04;
    background: rgba(202, 138, 4, 0.15);
    color: #fef08a;
  }
  .severity-badge.severity-low {
    border-left-color: #a1a1aa;
    background: rgba(161, 161, 170, 0.12);
    color: #e4e4e7;
  }
</style>
