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
    border-left-color: var(--color-severity-critical);
    background: color-mix(in srgb, var(--color-severity-critical) 12%, transparent);
    color: var(--color-severity-critical-text);
  }
  .severity-badge.severity-high {
    border-left-color: var(--color-severity-high);
    background: color-mix(in srgb, var(--color-severity-high) 15%, transparent);
    color: var(--color-severity-high-text);
  }
  .severity-badge.severity-medium {
    border-left-color: var(--color-severity-medium);
    background: color-mix(in srgb, var(--color-severity-medium) 15%, transparent);
    color: var(--color-severity-medium-text);
  }
  .severity-badge.severity-low {
    border-left-color: var(--color-severity-low);
    background: color-mix(in srgb, var(--color-neutral) 12%, transparent);
    color: var(--color-severity-low-text);
  }
</style>
