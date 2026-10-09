<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import { formatRelativeTime } from '../lib/date'
  import Button from './common/Button.svelte'
  import SeverityBadge from './common/SeverityBadge.svelte'

  interface Invariant {
    id: string
    title: string
    status: 'pending' | 'active' | 'inactive' | 'archived'
    severity: 'critical' | 'high' | 'medium' | 'low'
    lastResult: 'passed' | 'failed' | 'not-testable' | null
    lastTestedAt: string | null
    lastSuccessAt: string | null
    createdAt: string
    createdBy: string
  }

  interface ProtocolEntry {
    id: string
    invariantId: string
    invariantTitle?: string
    result: 'passed' | 'failed' | 'not-testable'
    summary: string | null
    testedAt: string
    createdBy: string
    createdByDisplay?: string
    labels: Record<string, string>
  }

  interface Page<T> {
    data: T[]
    meta: { total: number }
  }

  // Counts come from the API's meta.total (REQ-UI-069) — never from a partial page of rows.
  let counts = $state({ active: 0, pending: 0, inactive: 0, passed: 0, failed: 0, notTestable: 0 })
  let failing = $state<{ invariant: Invariant; latestFailedProtocol: ProtocolEntry | null }[]>([])
  let pendingList = $state<Invariant[]>([])
  let recent = $state<ProtocolEntry[]>([])
  let loading = $state(true)
  let errorMsg = $state('')

  const neverTested = $derived(Math.max(0, counts.active - counts.passed - counts.failed - counts.notTestable))
  const share = (n: number) => (counts.active > 0 ? (n / counts.active) * 100 : 0)

  async function total(query: string): Promise<number> {
    return (await api<Page<unknown>>(`/api/v1/invariants?${query}&limit=1`)).meta.total
  }

  async function loadDashboardData() {
    loading = true
    errorMsg = ''
    try {
      const [active, pending, inactive, passed, failed, notTestable, failingPage, pendingPage, recentPage] = await Promise.all([
        total('status=active'),
        total('status=pending'),
        total('status=inactive'),
        total('status=active&lastResult=passed'),
        total('status=active&lastResult=failed'),
        total('status=active&lastResult=not-testable'),
        api<Page<Invariant>>('/api/v1/invariants?status=active&lastResult=failed&limit=10'),
        api<Page<Invariant>>('/api/v1/invariants?status=pending&limit=5'),
        api<Page<ProtocolEntry>>('/api/v1/protocol?limit=5'),
      ])
      counts = { active, pending, inactive, passed, failed, notTestable }
      pendingList = pendingPage.data
      recent = recentPage.data

      failing = await Promise.all(
        failingPage.data.map(async (inv) => {
          try {
            const res = await api<Page<ProtocolEntry>>(`/api/v1/protocol?invariantId=${inv.id}&result=failed&limit=1`)
            return { invariant: inv, latestFailedProtocol: res.data[0] || null }
          } catch {
            return { invariant: inv, latestFailedProtocol: null }
          }
        }),
      )
      failing.sort((a, b) => (b.latestFailedProtocol?.testedAt || '').localeCompare(a.latestFailedProtocol?.testedAt || ''))
    } catch (err: any) {
      errorMsg = err.message || 'Failed to load dashboard data.'
    } finally {
      loading = false
    }
  }

  onMount(() => {
    loadDashboardData()
  })

  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }

  function summaryPreview(summary: string | null): string {
    if (!summary) return ''
    const clean = summary.replace(/[#*`_>]/g, '').replace(/\s+/g, ' ').trim()
    return clean.length > 90 ? clean.slice(0, 90) + '…' : clean
  }

  // Bounds how long this could have been broken (F-FE-068): only that nothing later passed.
  function failingSinceLabel(inv: Invariant): string {
    if (inv.lastSuccessAt) return `last passed ${formatRelativeTime(inv.lastSuccessAt)}`
    return `never passed (created ${formatRelativeTime(inv.createdAt)})`
  }

  function plural(n: number, one: string, many: string): string {
    return `${n} ${n === 1 ? one : many}`
  }
</script>

<div class="dashboard">
  <div class="dashboard-header">
    <h1>Dashboard</h1>
    <Button variant="secondary" size="small" onclick={loadDashboardData} aria-label="Refresh dashboard data">Refresh</Button>
  </div>

  {#if loading}
    <p class="muted">Loading…</p>
  {:else if errorMsg}
    <div class="panel error-panel" role="alert">
      <span>{errorMsg}</span>
      <Button variant="secondary" size="small" onclick={loadDashboardData}>Retry</Button>
    </div>
  {:else}
    <section class="overview">
      <div class="panel distribution" aria-label="Latest results of active invariants">
        <div class="panel-label">Latest result of {plural(counts.active, 'active invariant', 'active invariants')}</div>
        {#if counts.active > 0}
          <div class="bar" role="img" aria-label="{counts.passed} passed, {counts.failed} failed, {counts.notTestable} not testable, {neverTested} never tested">
            <span class="seg seg-passed" style="width: {share(counts.passed)}%"></span>
            <span class="seg seg-failed" style="width: {share(counts.failed)}%"></span>
            <span class="seg seg-not-testable" style="width: {share(counts.notTestable)}%"></span>
            <span class="seg seg-untested" style="width: {share(neverTested)}%"></span>
          </div>
        {/if}
        <div class="legend">
          <a href="/active?result=passed" onclick={(e) => { e.preventDefault(); navigate('/active?result=passed') }}><span class="dot dot-passed"></span>{counts.passed} passed</a>
          <a href="/active?result=failed" onclick={(e) => { e.preventDefault(); navigate('/active?result=failed') }}><span class="dot dot-failed"></span>{counts.failed} failed</a>
          <a href="/active?result=not-testable" onclick={(e) => { e.preventDefault(); navigate('/active?result=not-testable') }}><span class="dot dot-not-testable"></span>{counts.notTestable} not testable</a>
          <span class="muted"><span class="dot dot-untested"></span>{neverTested} never tested</span>
        </div>
      </div>
      <button class="panel stat" onclick={() => navigate('/review')}>
        <span class="panel-label">Pending review</span>
        <span class="stat-value" class:attention={counts.pending > 0}>{counts.pending}</span>
      </button>
      <button class="panel stat" onclick={() => navigate('/inactive')}>
        <span class="panel-label">Inactive</span>
        <span class="stat-value">{counts.inactive}</span>
      </button>
    </section>

    <!-- Status line: what the numbers mean and what to do (REQ-UI-069) -->
    {#if counts.active === 0}
      <div class="status-line status-neutral">No active invariants yet. Approve proposals in <a href="/review" onclick={(e) => { e.preventDefault(); navigate('/review') }}>Review</a> to start tracking.</div>
    {:else if counts.failed > 0}
      <div class="status-line status-failed">{plural(counts.failed, 'invariant is', 'invariants are')} violated — see below.</div>
    {:else if counts.notTestable > 0 || neverTested > 0}
      <div class="status-line status-warning">
        No violations.
        {#if counts.notTestable > 0}
          {plural(counts.notTestable, 'invariant', 'invariants')} could not be verified (not testable) —
          <a href="/active?result=not-testable" onclick={(e) => { e.preventDefault(); navigate('/active?result=not-testable') }}>show them</a>.
        {/if}
        {#if neverTested > 0}
          {plural(neverTested, 'active invariant has', 'active invariants have')} never been tested.
        {/if}
      </div>
    {:else}
      <div class="status-line status-passed">All {counts.active} active invariants passed their latest check.</div>
    {/if}

    {#if failing.length > 0}
      <section class="section">
        <h2>Violated invariants</h2>
        <ul class="rows">
          {#each failing as item}
            {@const inv = item.invariant}
            {@const proto = item.latestFailedProtocol}
            <li>
              <a class="row" href={proto ? `/protocol/run/${proto.id}` : `/inv/${inv.id}`} onclick={(e) => { e.preventDefault(); navigate(proto ? `/protocol/run/${proto.id}` : `/inv/${inv.id}`) }}>
                <span class="result result-failed" aria-label="failed">✗</span>
                <span class="row-main">
                  <span class="row-title">{inv.title}</span>
                  {#if proto?.summary}<span class="row-sub">{summaryPreview(proto.summary)}</span>{/if}
                </span>
                <SeverityBadge severity={inv.severity} />
                <span class="row-meta">{proto ? formatRelativeTime(proto.testedAt) : ''}<br />{failingSinceLabel(inv)}</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <div class="columns">
      <section class="section">
        <h2>Pending review</h2>
        {#if pendingList.length === 0}
          <p class="muted">No proposals waiting.</p>
        {:else}
          <ul class="rows">
            {#each pendingList as inv}
              <li>
                <a class="row" href="/inv/{inv.id}" onclick={(e) => { e.preventDefault(); navigate(`/inv/${inv.id}`) }}>
                  <span class="row-main"><span class="row-title">{inv.title}</span></span>
                  <span class="row-meta">{formatRelativeTime(inv.createdAt)}</span>
                </a>
              </li>
            {/each}
          </ul>
          {#if counts.pending > pendingList.length}
            <a class="more" href="/review" onclick={(e) => { e.preventDefault(); navigate('/review') }}>→ All {counts.pending} proposals</a>
          {/if}
        {/if}
      </section>

      <section class="section">
        <h2>Recent activity</h2>
        {#if recent.length === 0}
          <p class="muted">No results reported yet.</p>
        {:else}
          <ul class="rows">
            {#each recent as entry}
              <li>
                <a class="row" href="/protocol/run/{entry.id}" onclick={(e) => { e.preventDefault(); navigate(`/protocol/run/${entry.id}`) }}>
                  <span class="result result-{entry.result}" aria-label={entry.result}>{resultIcon(entry.result)}</span>
                  <span class="row-main"><span class="row-title">{entry.invariantTitle || entry.invariantId}</span></span>
                  <span class="row-meta">{formatRelativeTime(entry.testedAt)}</span>
                </a>
              </li>
            {/each}
          </ul>
          <a class="more" href="/protocol" onclick={(e) => { e.preventDefault(); navigate('/protocol') }}>→ Full protocol</a>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .dashboard {
    max-width: 1100px;
    margin: 0 auto;
    padding: var(--space-6);
    font-size: var(--font-size-sm);
  }

  .dashboard-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-4);
  }

  h1 {
    font-size: var(--font-size-lg);
    font-weight: 600;
    margin: 0;
  }

  h2 {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-muted);
    margin: 0 0 var(--space-2);
  }

  .muted {
    color: var(--color-text-muted);
  }

  .panel {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-3) var(--space-4);
    color: var(--color-text);
    font: inherit;
    text-align: left;
  }

  .panel-label {
    display: block;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .overview {
    display: grid;
    grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }

  .stat {
    cursor: pointer;
  }

  .stat:hover {
    border-color: var(--color-primary);
  }

  .stat-value {
    display: block;
    font-size: var(--font-size-xl);
    font-weight: 600;
    margin-top: var(--space-1);
  }

  .stat-value.attention {
    color: var(--color-warning);
  }

  .bar {
    display: flex;
    height: 8px;
    border-radius: 4px;
    overflow: hidden;
    background: var(--color-surface-raised);
    margin: var(--space-2) 0;
  }

  .seg-passed { background: var(--color-success); }
  .seg-failed { background: var(--color-error); }
  .seg-not-testable { background: var(--color-warning); }
  .seg-untested { background: var(--color-text-disabled); }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
  }

  .legend a {
    color: var(--color-text);
  }

  .legend a:hover {
    text-decoration: underline;
  }

  .dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: var(--space-1);
  }

  .dot-passed { background: var(--color-success); }
  .dot-failed { background: var(--color-error); }
  .dot-not-testable { background: var(--color-warning); }
  .dot-untested { background: var(--color-text-disabled); }

  .status-line {
    margin: var(--space-3) 0 var(--space-6);
    padding: var(--space-2) var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-text-disabled);
  }

  .status-failed { border-left-color: var(--color-error); }
  .status-warning { border-left-color: var(--color-warning); }
  .status-passed { border-left-color: var(--color-success); }

  .section {
    margin-bottom: var(--space-6);
  }

  .columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-6);
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
  }

  .rows li + li {
    border-top: 1px solid var(--color-border-subtle);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    color: var(--color-text);
  }

  .row:hover {
    background: var(--color-surface-raised);
  }

  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .row-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-sub {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-meta {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    text-align: right;
    white-space: nowrap;
  }

  .result {
    font-weight: 700;
    width: 1em;
    text-align: center;
  }

  .result-passed { color: var(--color-success); }
  .result-failed { color: var(--color-error-text); }
  .result-not-testable { color: var(--color-warning); }

  .more {
    display: inline-block;
    margin-top: var(--space-2);
    font-size: var(--font-size-xs);
  }

  .error-panel {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-left: 3px solid var(--color-error);
  }

  @media (max-width: 800px) {
    .overview,
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
