<script lang="ts">
  interface Props {
    result: 'passed' | 'failed' | 'not-testable';
  }
  const { result }: Props = $props();

  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }
</script>

<div class="result-badge result-{result}">
  <span class="result-icon" aria-hidden="true">{resultIcon(result)}</span>
  <span>{result.charAt(0).toUpperCase() + result.slice(1)}</span>
</div>

<style>
  .result-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--font-size-sm);
    font-weight: 600;
    padding: 6px 12px;
    border-radius: 4px;
    width: fit-content;
    line-height: 1.2;
  }

  .result-icon {
    font-size: 1.1em;
    font-weight: 700;
    line-height: 1;
  }

  /* Badge pattern from design-system.md: surface background, coloured left edge and text
     (a translucent tint would push the text below 4.5:1 on cards — PR-110). */
  .result-badge.result-passed {
    background: var(--color-surface);
    color: var(--color-success);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-success);
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.15);
  }

  .result-badge.result-failed {
    background: var(--color-surface);
    color: var(--color-error-text);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-error);
    box-shadow: 0 0 12px rgba(248, 113, 113, 0.2);
    animation: pulse-badge 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
  }

  .result-badge.result-not-testable {
    background: var(--color-surface);
    color: var(--color-warning);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-warning);
    box-shadow: 0 0 12px rgba(251, 191, 36, 0.15);
  }

  @keyframes pulse-badge {
    0%, 100% {
      opacity: 1;
      box-shadow: 0 0 12px rgba(248, 113, 113, 0.2);
    }
    50% {
      opacity: .85;
      box-shadow: 0 0 18px rgba(248, 113, 113, 0.35);
    }
  }
</style>
