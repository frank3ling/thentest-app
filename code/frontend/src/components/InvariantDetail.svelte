<script lang="ts">
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import type { Invariant } from '../lib/types'
  import { renderMarkdown } from '../lib/markdown'
  import { formatDateTime, formatRelativeTime } from '../lib/date'
  import SeverityBadge from './common/SeverityBadge.svelte'
  import ResultBadge from './common/ResultBadge.svelte'
  import MetadataList from './common/MetadataList.svelte'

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
      const protRes = await api<{ data: ProtocolEntry[] }>(`/api/v1/protocol?invariantId=${invId}&limit=5`)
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
    <div class="detail-header">
      <div class="back-btns-container">
        {#if fromRun}
          <button class="back-btn" onclick={goBackToList} aria-label="Back to List">← Back to Invariants</button>
          <button class="back-btn run-back-btn" onclick={() => navigate(`/protocol/run/${fromRun}`)} aria-label="Back to Run">← Back to Run ({fromRun})</button>
        {:else}
          <button class="back-btn" onclick={goBackToList} aria-label="Back">← Back to List</button>
        {/if}
      </div>
      <div class="header-main">
        <h1>{invariant.title}</h1>
        <div class="meta-chips">
          <span class="status-badge status-{invariant.status}">{invariant.status.charAt(0).toUpperCase() + invariant.status.slice(1)}</span>
          <SeverityBadge severity={invariant.severity} />
          {#if invariant.source === 'ai'}
            <span class="agent-badge" title="Created by an agent via API key or MCP">Agent</span>
          {/if}
        </div>
      </div>
    </div>

    <div class="detail-grid">
      <!-- Left Column: Main Spec Fields -->
      <div class="main-content">
        <section class="detail-section statement-card">
          <h2>Statement</h2>
          <div class="markdown-content statement-text">
            {@html renderMarkdown(invariant.statement)}
          </div>
        </section>

        {#if invariant.precondition}
          <section class="detail-section">
            <h2>Precondition</h2>
            <div class="markdown-content">
              {@html renderMarkdown(invariant.precondition)}
            </div>
          </section>
        {/if}

        <section class="detail-section">
          <h2>Assertion</h2>
          <div class="markdown-content">
            {@html renderMarkdown(invariant.assertion)}
          </div>
        </section>

        <section class="detail-section">
          <h2>Failure Indicator</h2>
          <div class="markdown-content">
            {@html renderMarkdown(invariant.failureIndicator)}
          </div>
        </section>

        {#if invariant.verificationHint}
          <section class="detail-section">
            <h2>Verification Hint</h2>
            <div class="markdown-content">
              {@html renderMarkdown(invariant.verificationHint)}
            </div>
          </section>
        {/if}

        <!-- Recent Verification Runs -->
        <section class="detail-section">
          <h2>Recent Verification Runs</h2>
          {#if protocols.length === 0}
            <p class="empty-text">No verification runs recorded for this invariant.</p>
          {:else}
            <div class="table-wrapper">
              <table aria-label="Recent verification runs">
                <thead>
                  <tr>
                    <th scope="col">Result</th>
                    <th scope="col">Performed by</th>
                    <th scope="col">Labels</th>
                  </tr>
                </thead>
                <tbody>
                  {#each protocols as run}
                    <tr class="interactive">
                      <td>
                        <a
                          href={`/protocol/run/${run.id}?fromRun=${id}`}
                          class="row-link run-link-cell-text"
                          style="display: inline-flex; align-items: center;"
                          onclick={(e) => { e.preventDefault(); navigate(`/protocol/run/${run.id}?fromRun=${id}`) }}
                        >
                          <span class="result result-{run.result}" role="img" aria-label="Status: {run.result}" style="font-weight: 700; margin-right: var(--space-2);">
                            {resultIcon(run.result)}
                          </span>
                          <span class="muted-text" style="font-size: var(--font-size-xs);">{formatRelativeTime(run.testedAt)}</span>
                        </a>
                      </td>
                      <td>
                        <span class="run-actor" style="font-weight: 500;">
                          {run.labels.agent || run.createdByDisplay || run.createdBy}
                        </span>
                      </td>
                      <td>
                        <div class="run-labels">
                          <!-- Session Badge -->
                          {#if run.labels.session}
                            <span class="label-tag">
                              <span class="tag-key">session:</span>
                              <span class="tag-val">{run.labels.session}</span>
                            </span>
                          {/if}

                          <!-- Release Badge -->
                          {#if run.labels.release}
                            <span class="label-tag">
                              <span class="tag-key">release:</span>
                              <span class="tag-val">{run.labels.release}</span>
                            </span>
                          {/if}

                          <!-- Custom labels -->
                          {#if run.labels}
                            {#each Object.entries(run.labels) as [key, value]}
                              {#if key !== 'agent' && key !== 'session' && key !== 'release' && (!invariant.labels || !invariant.labels[key])}
                                <span class="label-tag">
                                  <span class="tag-key">{key}:</span>
                                  <span class="tag-val">{value}</span>
                                </span>
                              {/if}
                            {/each}
                          {/if}
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </section>
      </div>

      <!-- Right Column: Sidebar (Verification, Actions, Meta, Labels) -->
      <aside class="sidebar">
        <!-- Verification Run Status Card -->
        {#if invariant.lastResult}
          <section class="sidebar-section run-status-card">
            <h2>Verification</h2>
            <div class="run-status-content">
              <ResultBadge result={invariant.lastResult} />
              <div class="run-meta-simple">
                {#if invariant.lastTestedAt}
                  <span>Last test: {formatDateTime(invariant.lastTestedAt)}</span>
                {/if}
                {#if invariant.lastResult === 'failed' && invariant.lastSuccessAt}
                  <span class="last-success-alert">Last success: {formatDateTime(invariant.lastSuccessAt)}</span>
                {/if}
              </div>
            </div>
          </section>
        {/if}

        <!-- Actions Card -->
        <section class="sidebar-section actions-card">
          <h2>Actions</h2>
          <div class="sidebar-actions">
            {#if invariant.status === 'pending'}
              <button class="primary full-width" onclick={() => transitionStatus('active')} disabled={transitioning}>Activate</button>
              <button class="secondary full-width" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
            {:else if invariant.status === 'active'}
              <button class="secondary full-width" onclick={() => transitionStatus('inactive')} disabled={transitioning}>Inactivate</button>
              <button class="secondary full-width" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
            {:else if invariant.status === 'inactive'}
              <button class="primary full-width" onclick={() => transitionStatus('active')} disabled={transitioning}>Activate</button>
              <button class="secondary full-width" onclick={() => transitionStatus('archived')} disabled={transitioning}>Archive</button>
            {:else if invariant.status === 'archived'}
              <button class="primary full-width" onclick={() => transitionStatus('pending')} disabled={transitioning}>Reactivate</button>
            {/if}

            {#if invariant.status !== 'archived'}
              <hr class="actions-divider" />
              <button class="secondary full-width" onclick={() => navigate(`/inv/${invariant!.id}/edit`)} disabled={transitioning}>Edit Specification</button>
            {/if}
          </div>
        </section>

        <!-- Labels Card -->
        {#if invariant.labels && Object.keys(invariant.labels).length > 0}
          <section class="sidebar-section labels-card">
            <h2>Labels</h2>
            <div class="labels-list">
              {#each Object.entries(invariant.labels) as [key, value]}
                <span class="label-tag">
                  <span class="tag-key">{key}:</span>
                  <span class="tag-val">{value}</span>
                </span>
              {/each}
            </div>
          </section>
        {/if}

        <!-- Details & Audit Card -->
        <section class="sidebar-section details-card">
          <h2>Metadata</h2>
          <MetadataList items={[
            invariant.referenceUrl ? {
              label: 'Reference',
              value: truncateUrl(invariant.referenceUrl),
              href: invariant.referenceUrl,
              external: true
            } : undefined,
            {
              label: 'Created',
              value: formatDateTime(invariant.createdAt)
            },
            {
              label: 'Created By',
              value: invariant.createdByDisplay || invariant.createdBy
            },
            {
              label: 'Updated',
              value: formatDateTime(invariant.updatedAt)
            },
            {
              label: 'ID',
              value: invariant.id,
              isId: true
            }
          ].filter(Boolean) as any[]} />
        </section>
      </aside>
    </div>
  {/if}
</div>

<style>
  .detail-view {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-8);
    width: 100%;
  }

  @media (max-width: 768px) {
    .detail-view {
      padding: var(--space-4) var(--space-4);
    }
  }

  .alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-error) 25%, transparent);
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
    margin-bottom: var(--space-6);
  }

  .header-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    margin-top: var(--space-4);
    flex-wrap: wrap;
  }

  h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--color-text);
    margin: 0;
    line-height: 1.2;
    flex: 1;
    min-width: 300px;
  }

  .meta-chips {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .status-badge,
  .agent-badge {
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

  .status-pending { border-left-color: var(--color-warning); }
  .status-active { border-left-color: var(--color-success); }
  .status-inactive { border-left-color: var(--color-error); }
  .status-archived { border-left-color: var(--color-neutral); }

  .agent-badge { border-left-color: var(--color-agent); }

  /* Grid Layout */
  .detail-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-6);
    margin-top: var(--space-4);
  }

  @media (min-width: 1024px) {
    .detail-grid {
      /* minmax(0, …): long labels or words must not push the side column out of view */
      grid-template-columns: minmax(0, 7fr) minmax(0, 3fr);
      align-items: start;
    }
  }

  .main-content {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  @media (min-width: 1024px) {
    .sidebar {
      position: sticky;
      top: var(--space-4);
    }
  }

  /* Cards styling */
  .detail-section {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-6);
    transition: border-color 150ms ease;
  }

  .sidebar-section {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-4);
    transition: border-color 150ms ease;
  }

  .detail-section:hover,
  .sidebar-section:hover {
    border-color: color-mix(in srgb, var(--color-white) 12%, transparent);
  }

  .statement-card {
    border: 1px solid color-mix(in srgb, var(--color-primary) 40%, transparent);
    border-left: 4px solid var(--color-primary);
    background: linear-gradient(90deg, color-mix(in srgb, var(--color-primary) 2%, transparent) 0%, transparent 100%), var(--color-surface);
  }

  .detail-section h2,
  .sidebar-section h2 {
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
    text-transform: none;
    letter-spacing: normal;
    margin: 0 0 var(--space-4) 0;
    border-bottom: 1px solid var(--color-border-subtle);
    padding-bottom: var(--space-3);
  }

  .statement-card h2 {
    color: var(--color-primary-300);
  }

  .statement-text {
    font-size: var(--font-size-lg);
    font-weight: 500;
    line-height: 1.5;
    color: var(--color-text);
  }

  /* Sidebar Actions */
  .sidebar-actions {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .actions-divider {
    border: none;
    border-top: 1px solid var(--color-border-subtle);
    margin: var(--space-2) 0;
  }

  button.full-width {
    width: 100%;
    justify-content: center;
    padding: var(--space-2) var(--space-4);
    font-size: var(--font-size-sm);
  }

  /* Run Status Badge */
  .run-status-content {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }



  /* Labels List */
  .labels-list {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .label-tag {
    background: color-mix(in srgb, var(--color-white) 6%, transparent);
    border: 1px solid var(--color-border);
    border-radius: 9999px;
    padding: 3px 12px;
    font-size: var(--font-size-xs);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--color-text-muted);
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .tag-key {
    font-weight: 500;
  }

  .tag-val {
    color: var(--color-text);
    font-weight: 600;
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
    background: color-mix(in srgb, var(--color-white) 6%, transparent);
    padding: 2px 5px;
    border-radius: 3px;
    border: 1px solid var(--color-border);
    color: var(--color-primary-200);
  }

  .markdown-content :global(pre) {
    background: var(--color-code-bg);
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
    background: color-mix(in srgb, var(--color-white) 1%, transparent);
  }

  .empty {
    padding: var(--space-8);
    text-align: center;
    color: var(--color-text-muted);
  }

  .error-text {
    color: var(--color-error-text);
  }

  /* Runs List Styling */
  .result {
    font-weight: 700;
  }

  .run-labels {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }

  .run-labels .label-tag {
    background: color-mix(in srgb, var(--color-white) 5%, transparent);
    border: 1px solid var(--color-border);
    border-radius: 9999px;
    padding: 2px 8px;
    font-size: var(--font-size-xs);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--color-text-muted);
  }

  .run-labels .tag-key {
    font-weight: 500;
  }

  .run-labels .tag-val {
    color: var(--color-text);
    font-weight: 600;
  }

  .empty-text {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .runs-list-footer {
    margin-top: var(--space-4);
    display: flex;
    justify-content: flex-end;
  }
  .all-runs-link {
    font-size: var(--font-size-sm);
    color: var(--color-primary-text);
    text-decoration: none;
    font-weight: 500;
    transition: color 150ms ease;
  }
  .all-runs-link:hover {
    color: var(--color-text);
    text-decoration: underline;
  }

  .alert-warning {
    background: color-mix(in srgb, var(--color-warning) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-warning) 25%, transparent);
    color: var(--color-warning);
  }

  .alert-icon {
    flex-shrink: 0;
  }




  /* Row-as-link (F-FE-048): real anchor stretched over the positioned row. */
  tr.interactive {
    position: relative;
    cursor: pointer;
  }
  .row-link {
    color: inherit;
    text-decoration: none;
  }
  .row-link::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .row-link:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: -2px;
  }
</style>
