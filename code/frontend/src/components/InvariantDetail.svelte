<script lang="ts">
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import type { Invariant } from '../lib/types'
  import { renderMarkdown } from '../lib/markdown'
  import { formatDateTime, formatRelativeTime } from '../lib/date'
  import SeverityBadge from './common/SeverityBadge.svelte'

  interface Props {
    id: string
  }

  interface ProtocolEntry {
    id: string
    result: 'passed' | 'failed' | 'not-testable'
    summary: string | null
    testedAt: string
    createdBy: string
    createdByDisplay?: string
    labels: Record<string, string>
    attachments?: Array<{ url: string; type: 'image' | 'video' | 'log' | 'other'; name?: string }>
  }

  const { id }: Props = $props()

  const fromRun = $derived.by(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('fromRun')
  })

  let invariant = $state<Invariant | null>(null)
  let protocols = $state<ProtocolEntry[]>([])
  let loading = $state(true)
  let loadingError = $state('')
  let actionError = $state('')
  let transitioning = $state(false)

  // Monotonic token so a slow response for a previous id can't overwrite the
  // state of the currently displayed invariant (F-FE-046).
  let loadSeq = 0

  $effect(() => {
    loadInvariant(id)
  })

  async function loadInvariant(invId: string) {
    const seq = ++loadSeq
    loading = true
    loadingError = ''
    try {
      const inv = await api<Invariant>(`/api/v1/invariants/${invId}`)
      // 20 for the history strip (REQ-UI-071); the newest 5 also form the list (REQ-UI-022)
      const protRes = await api<{ data: ProtocolEntry[] }>(`/api/v1/protocol?invariantId=${invId}&limit=20`)
      if (seq !== loadSeq) return // a newer load started; discard this result
      invariant = inv
      protocols = protRes.data
    } catch (e: any) {
      if (seq !== loadSeq) return
      loadingError = e.message || 'Failed to load invariant'
      invariant = null
      protocols = []
    } finally {
      if (seq === loadSeq) loading = false
    }
  }

  async function transitionStatus(targetStatus: string) {
    if (!invariant || transitioning) return
    transitioning = true
    actionError = ''
    try {
      await api(`/api/v1/invariants/${invariant.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: targetStatus }),
      })
      // Reload the invariant to reflect new status
      await loadInvariant(invariant.id)
    } catch (e: any) {
      actionError = e.message || 'Transition failed'
    } finally {
      transitioning = false
    }
  }





  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }

  // Oldest left, newest right (REQ-UI-071)
  const history = $derived([...protocols].reverse())
  const recentRuns = $derived(protocols.slice(0, 5))

  function summaryPreview(summary: string | null): string {
    if (!summary) return ''
    const clean = summary.replace(/[#*`_>]/g, '').replace(/\s+/g, ' ').trim()
    return clean.length > 110 ? clean.slice(0, 110) + '…' : clean
  }

  function truncateUrl(url: string): string {
    try {
      const u = new URL(url)
      const path = u.pathname.length > 20 ? u.pathname.slice(0, 20) + '…' : u.pathname
      return u.host + path
    } catch {
      return url.slice(0, 40)
    }
  }

  function goBackToList() {
    try {
      const lastRoute = sessionStorage.getItem('lastInvariantListRoute') || 'active'
      navigate('/' + lastRoute)
    } catch {
      navigate('/active')
    }
  }
</script>
<div class="detail-view">
  {#if loading}
    <p class="empty">Loading…</p>
  {:else if loadingError}
    <p class="empty error-text">{loadingError}</p>
  {:else if invariant}
    {#if actionError}
      <div class="alert alert-error" role="alert">
        <span>{actionError}</span>
        <button class="close-alert-btn" onclick={() => actionError = ''} aria-label="Dismiss">×</button>
      </div>
    {/if}
    <div class="back-btns-container">
      {#if fromRun}
        <button class="back-btn" onclick={goBackToList} aria-label="Back to List">← Back to Invariants</button>
        <button class="back-btn run-back-btn" onclick={() => navigate(`/protocol/run/${fromRun}`)} aria-label="Back to Run">← Back to Run</button>
      {:else}
        <button class="back-btn" onclick={goBackToList} aria-label="Back">← Back to List</button>
      {/if}
    </div>

    <!-- Header: title, status chips, actions (PR-111) -->
    <header class="detail-header">
      <div class="header-main">
        <h1>{invariant.title}</h1>
        <div class="meta-chips">
          <span class="chip status-{invariant.status}">{invariant.status.charAt(0).toUpperCase() + invariant.status.slice(1)}</span>
          <SeverityBadge severity={invariant.severity} />
          {#if invariant.lastResult}
            <span class="chip chip-result result-{invariant.lastResult}">
              {resultIcon(invariant.lastResult)} {invariant.lastResult === 'not-testable' ? 'Not testable' : invariant.lastResult.charAt(0).toUpperCase() + invariant.lastResult.slice(1)}
              <span class="chip-time">· {formatRelativeTime(invariant.lastTestedAt)}</span>
            </span>
          {:else}
            <span class="chip chip-muted">Never tested</span>
          {/if}
          {#if invariant.source === 'ai'}
            <span class="chip agent-badge" title="Created by an agent via API key or MCP">Agent</span>
          {/if}
        </div>
        {#if invariant.lastResult === 'failed' && invariant.lastSuccessAt}
          <p class="last-success">Last success: {formatDateTime(invariant.lastSuccessAt)}</p>
        {/if}
      </div>
      <div class="header-actions">
        {#if invariant.status === 'pending'}
          <button class="primary" onclick={() => transitionStatus('active')} disabled={transitioning}>Activate</button>
          <button class="secondary" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
        {:else if invariant.status === 'active'}
          <button class="secondary" onclick={() => transitionStatus('inactive')} disabled={transitioning}>Inactivate</button>
          <button class="secondary" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
        {:else if invariant.status === 'inactive'}
          <button class="primary" onclick={() => transitionStatus('active')} disabled={transitioning}>Activate</button>
          <button class="secondary" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
        {:else if invariant.status === 'archived'}
          <button class="primary" onclick={() => transitionStatus('pending')} disabled={transitioning}>Reactivate</button>
        {/if}
        {#if invariant.status !== 'archived'}
          <span class="actions-divider" aria-hidden="true"></span>
          <button class="secondary" onclick={() => navigate(`/inv/${invariant!.id}/edit`)} disabled={transitioning}>Edit Specification</button>
        {/if}
      </div>
    </header>

    <!-- The statement, shown once and emphasised -->
    <section class="statement" aria-label="Statement">
      <div class="markdown-content">{@html renderMarkdown(invariant.statement)}</div>
    </section>

    <!-- Remaining fields as a compact label/value list -->
    <dl class="fields">
      {#if invariant.precondition}
        <dt>Precondition</dt>
        <dd class="markdown-content">{@html renderMarkdown(invariant.precondition)}</dd>
      {/if}
      <dt>Assertion</dt>
      <dd class="markdown-content">{@html renderMarkdown(invariant.assertion)}</dd>
      <dt>Failure indicator</dt>
      <dd class="markdown-content">{@html renderMarkdown(invariant.failureIndicator)}</dd>
      {#if invariant.verificationHint}
        <dt>Verification hint</dt>
        <dd class="markdown-content">{@html renderMarkdown(invariant.verificationHint)}</dd>
      {/if}
      {#if invariant.referenceUrl}
        <dt>Reference</dt>
        <dd><a href={invariant.referenceUrl} target="_blank" rel="noopener noreferrer">{truncateUrl(invariant.referenceUrl)}</a></dd>
      {/if}
      {#if invariant.labels && Object.keys(invariant.labels).length > 0}
        <dt>Labels</dt>
        <dd class="labels">
          {#each Object.entries(invariant.labels) as [key, value]}
            <span class="label-pair"><span class="tag-key">{key}</span>={value}</span>
          {/each}
        </dd>
      {/if}
      <dt>Created</dt>
      <dd>{formatDateTime(invariant.createdAt)} · {invariant.createdByDisplay || invariant.createdBy}</dd>
      <dt>Updated</dt>
      <dd>{formatDateTime(invariant.updatedAt)}{#if invariant.updatedBy} · {invariant.updatedBy}{/if}</dd>
      <dt>ID</dt>
      <dd class="mono">{invariant.id}</dd>
    </dl>

    <!-- Verification history (REQ-UI-071, REQ-UI-022, REQ-UI-023) -->
    <section class="history" aria-labelledby="history-title">
      <h2 id="history-title">Recent verifications</h2>
      {#if protocols.length === 0}
        <p class="empty-text">No verification results recorded for this invariant.</p>
      {:else}
        <div
          class="strip"
          role="group"
          aria-label="Last {history.length} results, oldest first: {history.filter((r) => r.result === 'passed').length} passed, {history.filter((r) => r.result === 'failed').length} failed, {history.filter((r) => r.result === 'not-testable').length} not testable"
        >
          {#each history as run}
            <a
              class="cell cell-{run.result}"
              href={`/protocol/run/${run.id}?fromRun=${id}`}
              title="{run.result} · {formatDateTime(run.testedAt)}"
              aria-label="{run.result}, {formatDateTime(run.testedAt)}"
              onclick={(e) => { e.preventDefault(); navigate(`/protocol/run/${run.id}?fromRun=${id}`) }}
            ></a>
          {/each}
        </div>
        <ul class="runs">
          {#each recentRuns as run}
            <li>
              <a class="run" href={`/protocol/run/${run.id}?fromRun=${id}`} onclick={(e) => { e.preventDefault(); navigate(`/protocol/run/${run.id}?fromRun=${id}`) }}>
                <span class="result result-{run.result}" role="img" aria-label="Status: {run.result}">{resultIcon(run.result)}</span>
                <span class="run-time">{formatRelativeTime(run.testedAt)}</span>
                <span class="run-summary">{summaryPreview(run.summary) || '—'}</span>
                <span class="run-actor">{run.labels?.agent || run.createdByDisplay || run.createdBy}</span>
              </a>
            </li>
          {/each}
        </ul>
        <a class="all-link" href={`/protocol/${invariant.id}`} onclick={(e) => { e.preventDefault(); navigate(`/protocol/${invariant!.id}`) }}>→ All results</a>
      {/if}
    </section>
  {/if}
</div>

<style>
  .detail-view {
    max-width: 1000px;
    margin: 0 auto;
    padding: var(--space-6);
    width: 100%;
    font-size: var(--font-size-sm);
  }

  @media (max-width: 768px) {
    .detail-view {
      padding: var(--space-4);
    }
  }

  .alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    background: rgba(248, 113, 113, 0.1);
    border: 1px solid rgba(248, 113, 113, 0.25);
    color: var(--color-error-text);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    margin-bottom: var(--space-6);
    font-size: var(--font-size-sm);
    font-weight: 500;
  }

  .close-alert-btn {
    background: none;
    border: none;
    color: inherit;
    font-size: var(--font-size-lg);
    cursor: pointer;
    padding: 0 var(--space-1);
    line-height: 1;
    opacity: 0.8;
    transition: opacity 150ms ease;
  }

  .close-alert-btn:hover {
    opacity: 1;
  }

  .back-btns-container {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .back-btn {
    background: none;
    border: none;
    color: var(--color-text-muted);
    cursor: pointer;
    padding: var(--space-1) 0;
    font-size: var(--font-size-sm);
    transition: color 150ms ease;
  }

  .back-btn:hover {
    color: var(--color-text);
  }

  .run-back-btn {
    color: var(--color-primary-text);
  }

  .run-back-btn:hover {
    color: var(--color-primary-200);
  }

  .detail-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-4);
    margin: var(--space-3) 0 var(--space-4);
    flex-wrap: wrap;
  }

  .header-main {
    flex: 1;
    min-width: 0;
  }

  h1 {
    font-size: var(--font-size-lg);
    font-weight: 600;
    line-height: 1.35;
    color: var(--color-text);
    margin: 0 0 var(--space-2);
    overflow-wrap: anywhere;
  }

  .meta-chips {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .chip {
    display: inline-block;
    font-size: var(--font-size-xs);
    font-weight: 600;
    padding: 3px 8px 3px 7px;
    border-radius: 3px;
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-text-disabled);
    line-height: 1.2;
  }

  .chip-time {
    font-weight: 400;
    color: var(--color-text-muted);
  }

  .chip-muted {
    color: var(--color-text-muted);
  }

  .status-pending { border-left-color: var(--color-warning); }
  .status-active { border-left-color: var(--color-success); }
  .status-inactive { border-left-color: var(--color-error); }
  .status-archived { border-left-color: var(--color-text-disabled); }

  .chip-result.result-passed { border-left-color: var(--color-success); color: var(--color-success); }
  .chip-result.result-failed { border-left-color: var(--color-error); color: var(--color-error-text); }
  .chip-result.result-not-testable { border-left-color: var(--color-warning); color: var(--color-warning); }

  .agent-badge { border-left-color: #a78bfa; }

  .last-success {
    margin: var(--space-2) 0 0;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .header-actions button {
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-sm);
  }

  .actions-divider {
    width: 1px;
    align-self: stretch;
    background: var(--color-border);
    margin: 0 var(--space-1);
  }

  .statement {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-primary);
    padding: var(--space-3) var(--space-4);
    font-size: var(--font-size-base);
    line-height: 1.55;
    margin-bottom: var(--space-4);
    overflow-wrap: anywhere;
  }

  .fields {
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr);
    gap: var(--space-2) var(--space-4);
    margin: 0 0 var(--space-6);
  }

  .fields dt {
    color: var(--color-text-muted);
  }

  .fields dd {
    margin: 0;
    color: var(--color-text);
    overflow-wrap: anywhere;
  }

  .labels {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }

  .tag-key {
    color: var(--color-text-muted);
  }

  .mono {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .history h2 {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-muted);
    margin: 0 0 var(--space-2);
  }

  .strip {
    display: flex;
    gap: 3px;
    margin-bottom: var(--space-3);
  }

  .cell {
    width: 14px;
    height: 14px;
    border-radius: 2px;
  }

  .cell:hover,
  .cell:focus-visible {
    outline: 2px solid var(--color-text);
    outline-offset: 1px;
  }

  .cell-passed { background: var(--color-success); }
  .cell-failed { background: var(--color-error); }
  .cell-not-testable { background: var(--color-warning); }

  .runs {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
  }

  .runs li + li {
    border-top: 1px solid var(--color-border-subtle);
  }

  .run {
    display: grid;
    grid-template-columns: 1.2em 7em minmax(0, 1fr) auto;
    gap: var(--space-3);
    align-items: baseline;
    padding: var(--space-2) var(--space-3);
    color: var(--color-text);
  }

  .run:hover {
    background: var(--color-surface-raised);
  }

  .run-time,
  .run-actor {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .run-summary {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result {
    font-weight: 700;
    text-align: center;
  }

  .result-passed { color: var(--color-success); }
  .result-failed { color: var(--color-error-text); }
  .result-not-testable { color: var(--color-warning); }

  .all-link {
    display: inline-block;
    margin-top: var(--space-2);
    font-size: var(--font-size-xs);
  }

  /* Markdown Content Styles */
  .markdown-content :global(p) {
    margin: 0 0 var(--space-3) 0;
    line-height: 1.6;
    color: var(--color-text);
  }

  .markdown-content :global(p:last-child) {
    margin-bottom: 0;
  }

  .markdown-content :global(ul), .markdown-content :global(ol) {
    margin: 0 0 var(--space-3) var(--space-4);
    padding: 0;
    line-height: 1.6;
    color: var(--color-text);
  }

  .markdown-content :global(ul:last-child), .markdown-content :global(ol:last-child) {
    margin-bottom: 0;
  }

  .markdown-content :global(li) {
    margin-bottom: var(--space-1);
  }

  .markdown-content :global(code) {
    font-family: var(--font-mono);
    font-size: 0.9em;
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 5px;
    border-radius: 3px;
    border: 1px solid var(--color-border);
    color: var(--color-primary-200);
  }

  .markdown-content :global(pre) {
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3) var(--space-4);
    margin: 0 0 var(--space-3) 0;
    overflow-x: auto;
  }

  .markdown-content :global(pre:last-child) {
    margin-bottom: 0;
  }

  .markdown-content :global(pre code) {
    background: none;
    border: none;
    padding: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text);
  }

  .markdown-content :global(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 0 0 var(--space-3) 0;
    font-size: var(--font-size-sm);
  }

  .markdown-content :global(table:last-child) {
    margin-bottom: 0;
  }

  .markdown-content :global(th), .markdown-content :global(td) {
    border: 1px solid var(--color-border);
    padding: var(--space-2) var(--space-3);
    text-align: left;
  }

  .markdown-content :global(th) {
    background: var(--color-surface-raised);
    color: var(--color-text);
    font-weight: 600;
  }

  .markdown-content :global(tr:nth-child(even) td) {
    background: rgba(255, 255, 255, 0.01);
  }

  .empty {
    padding: var(--space-8);
    text-align: center;
    color: var(--color-text-muted);
  }

  .error-text {
    color: var(--color-error-text);
  }

  .empty-text {
    color: var(--color-text-muted);
    margin: 0;
  }
</style>
