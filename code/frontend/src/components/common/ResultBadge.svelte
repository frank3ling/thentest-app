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

  .result-badge.result-passed {
    background: rgba(52, 211, 153, 0.18);
    color: #34d399;
    border: 1px solid rgba(52, 211, 153, 0.3);
    border-left: 3px solid #34d399;
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.15);
  }

  .result-badge.result-failed {
    background: rgba(248, 113, 113, 0.18);
    color: #f87171;
    border: 1px solid rgba(248, 113, 113, 0.3);
    border-left: 3px solid #f87171;
    box-shadow: 0 0 12px rgba(248, 113, 113, 0.2);
    animation: pulse-badge 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
  }

  .result-badge.result-not-testable {
    background: rgba(251, 191, 36, 0.18);
    color: #fbbf24;
    border: 1px solid rgba(251, 191, 36, 0.3);
    border-left: 3px solid #fbbf24;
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
