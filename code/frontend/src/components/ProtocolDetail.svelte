<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import type { Invariant, ProtocolEntry } from '../lib/types'
  import { renderMarkdown } from '../lib/markdown'
  import SeverityBadge from './common/SeverityBadge.svelte'
  import ResultBadge from './common/ResultBadge.svelte'
  import MetadataList from './common/MetadataList.svelte'
  import AttachmentCard from './common/AttachmentCard.svelte'
  import { formatDateTime } from '../lib/date'

  interface Props {
    id: string
  }

  const { id }: Props = $props()

  const fromRun = $derived.by(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('fromRun')
  })

  // State
  let protocol = $state<ProtocolEntry | null>(null)
  let invariant = $state<Invariant | null>(null)
  let loading = $state(true)
  let error = $state('')
  let fullscreenImage = $state<string | null>(null)

  // The image view is a modal dialog (REQ-A11Y-009, F-FE-084): it lives on <body>, the app behind
  // it is inert, focus moves to the close button and returns to the thumbnail on close.
  function imageDialog(node: HTMLElement) {
    const opener = document.activeElement as HTMLElement | null
    const app = document.getElementById('app')
    document.body.appendChild(node)
    app?.setAttribute('inert', '')
    node.querySelector<HTMLElement>('.close-fullscreen-btn')?.focus()
    return {
      destroy() {
        app?.removeAttribute('inert')
        node.remove()
        if (opener?.isConnected) opener.focus()
      }
    }
  }

  function closeImageOnEscape(e: KeyboardEvent) {
    if (fullscreenImage && e.key === 'Escape') fullscreenImage = null
  }

  async function loadData() {
    loading = true
    error = ''
    try {
      // Fetch protocol run details
      const entry = await api<ProtocolEntry>(`/api/v1/protocol/${id}`)
      protocol = entry

      // Fetch corresponding invariant
      try {
        invariant = await api<Invariant>(`/api/v1/invariants/${entry.invariantId}`)
      } catch {
        // Invariant might have been deleted or inaccessible, ignore and display ID only
        invariant = null
      }
    } catch (e: any) {
      error = e.message || 'Failed to load verification run.'
    } finally {
      loading = false
    }
  }

  // Load when ID changes
  $effect(() => {
    loadData()
  })

  // Date format helpers has been replaced with centralized utility.
</script>

<div class="detail-view">
  {#if loading}
    <p class="empty">Loading details...</p>
  {:else if error}
    <p class="empty error-text">{error}</p>
  {:else if protocol}
    <div class="detail-header">
      <div class="back-btns-container">
        {#if fromRun}
          <button class="back-btn" onclick={() => navigate('/protocol')} aria-label="Back to List">← Back to Protocol</button>
          <button class="back-btn run-back-btn" onclick={() => navigate(`/inv/${fromRun}`)} aria-label="Back to Invariant">← Back to Invariant</button>
        {:else}
          <button class="back-btn" onclick={() => navigate('/protocol')} aria-label="Back">← Back to List</button>
        {/if}
      </div>
      <div class="header-main">
        <h1>
          {invariant ? invariant.title : 'Verification Run Details'}
        </h1>
        <div class="meta-chips">
          {#if invariant}
            <SeverityBadge severity={invariant.severity} />
          {/if}
          {#if protocol.labels.agent}
            <span class="agent-badge">Agent</span>
          {/if}
        </div>
      </div>
    </div>

    <div class="detail-grid">
      <!-- Left Column: Main Run Info & Attachments -->
      <div class="main-content">
        <!-- Invariant Reference Card -->
        <section class="detail-section statement-card">
          <h2>Statement</h2>
          {#if invariant}
            <div class="markdown-content statement-text">
              {@html renderMarkdown(invariant.statement)}
            </div>
          {:else}
            <p class="muted-text">
              Invariant details could not be loaded. ID: <code>{protocol.invariantId}</code>
            </p>
          {/if}
        </section>

        <!-- Summary markdown content -->
        <section class="detail-section">
          <h2>Summary</h2>
          <div class="markdown-content">
            {@html renderMarkdown(protocol.summary || '*No summary reported.*')}
          </div>
        </section>

        <!-- Attachments -->
        {#if protocol.attachments && protocol.attachments.length > 0}
          <section class="detail-section">
            <h2>Attachments ({protocol.attachments.length})</h2>
            <AttachmentCard attachments={protocol.attachments} onZoom={(url) => { fullscreenImage = url }} />
          </section>
        {/if}
      </div>

      <!-- Right Column: Sidebar (Status, Meta, Labels) -->
      <aside class="sidebar">
        <!-- Verification Run Status Card -->
        <section class="sidebar-section run-status-card">
          <h2>Verification</h2>
          <div class="run-status-content">
            <ResultBadge result={protocol.result} />
          </div>
        </section>

        <!-- Labels Card -->
        {#if Object.keys(protocol.labels).length > 0}
          <section class="sidebar-section labels-card">
            <h2>Labels</h2>
            <div class="labels-list">
              {#each Object.entries(protocol.labels) as [key, value]}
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
            invariant ? {
              label: 'Invariant',
              value: invariant.title,
              href: `/inv/${invariant.id}?fromRun=${protocol!.id}`,
              onClick: (e: MouseEvent) => { e.preventDefault(); navigate(`/inv/${invariant!.id}?fromRun=${protocol!.id}`) }
            } : undefined,
            {
              label: 'Created',
              value: formatDateTime(protocol.testedAt)
            },
            {
              label: 'Created By',
              value: protocol.labels.agent ? protocol.labels.agent : (protocol.createdByDisplay || protocol.createdBy)
            },
            {
              label: 'ID',
              value: protocol.id,
              isId: true
            }
          ].filter(Boolean) as any[]} />
        </section>
      </aside>
    </div>
  {/if}
</div>

<svelte:window onkeydown={closeImageOnEscape} />

<!-- Fullscreen Image Zoom Overlay -->
{#if fullscreenImage}
  <!-- Backdrop click closes, like the close button; keyboard users have Escape and the button. -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    class="fullscreen-overlay"
    use:imageDialog
    onclick={(e) => { if (e.target === e.currentTarget) fullscreenImage = null }}
    role="dialog"
    aria-modal="true"
    aria-label="Image view"
    tabindex="-1"
  >
    <div class="fullscreen-content">
      <img src={fullscreenImage} alt="Fullscreen View" />
      <button class="close-fullscreen-btn" onclick={() => { fullscreenImage = null }} aria-label="Close image">✕ Close</button>
    </div>
  </div>
{/if}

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
    border-left-color: var(--color-agent);
  }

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

  /* Status badge on Sidebar */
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

  .markdown-content :global(pre code) {
    background: none;
    border: none;
    padding: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text);
  }



  /* Fullscreen Image Overlay */
  .fullscreen-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1000;
    background: color-mix(in srgb, var(--color-black) 90%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-8);
  }

  .fullscreen-content {
    position: relative;
    max-width: 90%;
    max-height: 90%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
  }

  .fullscreen-content img {
    max-width: 100%;
    max-height: 80dvh;
    object-fit: contain;
    border-radius: var(--radius);
    box-shadow: 0 0 32px color-mix(in srgb, var(--color-black) 80%, transparent);
  }

  .close-fullscreen-btn {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    color: var(--color-text);
    font-size: var(--font-size-sm);
    padding: var(--space-2) var(--space-4);
  }

  .close-fullscreen-btn:hover {
    border-color: var(--color-primary);
    color: var(--color-primary-text);
  }

  .empty {
    padding: var(--space-12);
    text-align: center;
    color: var(--color-text-muted);
  }

  .error-text {
    color: var(--color-error-text);
  }

  .muted-text {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
  }
</style>
