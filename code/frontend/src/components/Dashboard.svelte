<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import { formatRelativeTime } from '../lib/date'
  import KpiCard from './common/KpiCard.svelte'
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

  let invariants = $state<Invariant[]>([])
  let failedInvariantsWithProtocols = $state<{ invariant: Invariant; latestFailedProtocol: ProtocolEntry | null }[]>([])
  let loading = $state(true)
  let errorMsg = $state('')

  // Computations
  const totalActive = $derived(invariants.filter(i => i.status === 'active').length)
  const totalPending = $derived(invariants.filter(i => i.status === 'pending').length)
  const failedInvs = $derived(invariants.filter(i => i.status === 'active' && i.lastResult === 'failed'))
  const passingActiveCount = $derived(invariants.filter(i => i.status === 'active' && i.lastResult === 'passed').length)
  const healthPercent = $derived(totalActive > 0 ? Math.round((passingActiveCount / totalActive) * 100) : 100)

  async function loadDashboardData() {
    loading = true
    errorMsg = ''
    try {
      // Fetch invariants
      const invRes = await api<{ data: Invariant[] }>('/api/v1/invariants?limit=200')
      invariants = invRes.data

      // For all active failing invariants, fetch their latest failed protocol
      const activeFailing = invariants.filter(i => i.status === 'active' && i.lastResult === 'failed')
      
      const protocolPromises = activeFailing.map(async (inv) => {
        try {
          const res = await api<{ data: ProtocolEntry[] }>(`/api/v1/protocol?invariantId=${inv.id}&result=failed&limit=1`)
          return {
            invariant: inv,
            latestFailedProtocol: res.data[0] || null
          }
        } catch (err) {
          console.error(`Failed to fetch protocol for invariant ${inv.id}:`, err)
          return {
            invariant: inv,
            latestFailedProtocol: null
          }
        }
      })
      
      const resolved = await Promise.all(protocolPromises)
      // Sort by testedAt date descending (newest failures first)
      resolved.sort((a, b) => {
        const dateA = a.latestFailedProtocol?.testedAt || ''
        const dateB = b.latestFailedProtocol?.testedAt || ''
        return dateB.localeCompare(dateA)
      })
      failedInvariantsWithProtocols = resolved
    } catch (err: any) {
      errorMsg = err.message || 'Failed to load dashboard data.'
    } finally {
      loading = false
    }
  }

  onMount(() => {
    loadDashboardData()
  })

  // Helper functions matching ProtocolList.svelte
  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }

  function truncate(str: string, len: number): string {
    if (str.length <= len) return str
    return str.slice(0, len) + '...'
  }

  function summaryPreview(summary: string | null): string {
    if (!summary) return ''
    const clean = summary
      .replace(/[#*`_]/g, '')
      .replace(/\n+/g, ' ')
      .trim()
    return clean.length > 80 ? clean.slice(0, 80) + '...' : clean
  }

  // Bounds how long this could have been broken — the relative time on the
  // latest run alone can't distinguish "just failed" from "nobody has looked
  // in weeks" (F-FE-068). Doesn't claim continuous failure since then, only
  // that nothing later is known to have passed — same framing/wording as
  // InvariantDetail.svelte's "Last success" line, for consistency.
  function failingSinceLabel(inv: Invariant): string {
    if (inv.lastSuccessAt) {
      return `last passed ${formatRelativeTime(inv.lastSuccessAt)}`
    }
    return `never passed (created ${formatRelativeTime(inv.createdAt)})`
  }
</script>

<div class="dashboard-container">
  <div class="dashboard-header">
    <div class="title-group">
      <h1>Dashboard</h1>
      <p class="subtitle">System quality status and active action items.</p>
    </div>
    <Button variant="secondary" onclick={loadDashboardData} aria-label="Refresh dashboard data">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
      <span>Refresh</span>
    </Button>
  </div>

  {#if loading}
    <div class="loading-state">
      <div class="spinner"></div>
      <p>Analyzing quality metrics...</p>
    </div>
  {:else if errorMsg}
    <div class="error-card">
      <p>{errorMsg}</p>
      <button class="btn btn-primary" onclick={loadDashboardData}>Retry</button>
    </div>
  {:else}
    <!-- KPI Overview -->
    <div class="kpi-grid">
      <!-- Quality Health -->
      <KpiCard title="Quality Health" value="{healthPercent}%" variant={healthPercent >= 90 ? 'success' : (healthPercent >= 70 ? 'warning' : 'danger')}>
        {#snippet icon()}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
        {/snippet}
      </KpiCard>

      <!-- Failing Invariants -->
      <KpiCard 
        title="Failing Invariants" 
        value={failedInvs.length} 
        variant={failedInvs.length > 0 ? 'danger' : 'neutral'}
        onclick={() => navigate('/protocol?result=failed')}
      >
        {#snippet icon()}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        {/snippet}
      </KpiCard>

      <!-- Pending Review -->
      <KpiCard 
        title="Pending Review" 
        value={totalPending} 
        variant={totalPending > 0 ? 'warning' : 'neutral'}
        onclick={() => navigate('/review')}
      >
        {#snippet icon()}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        {/snippet}
      </KpiCard>

      <!-- Active Invariants -->
      <KpiCard 
        title="Active Invariants" 
        value={totalActive} 
        variant="neutral"
        onclick={() => navigate('/active')}
      >
        {#snippet icon()}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        {/snippet}
      </KpiCard>
    </div>

    <!-- Minimalist Content Layout -->
    <div class="dashboard-content">
      {#if failedInvs.length === 0}
        <div class="clean-state glass">
          <div class="success-glow"></div>
          <svg class="success-icon" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 6 12 12 16 14"/>
          </svg>
          <h2>All Systems Nominal</h2>
          <p>Your systems are healthy. All active invariants are passing and there are no failures requiring review.</p>
        </div>
      {:else}
        <!-- Section: Active Failures -->
        <div class="failures-section">
          <h2 class="section-title">
            <span class="pulse-red"></span>
            <span>Active Failures</span>
            <span class="section-subtitle">(showing up to 10 most recent)</span>
          </h2>
          <div class="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th scope="col" class="col-result">Result</th>
                  <th scope="col" class="col-severity">Severity</th>
                  <th scope="col" class="col-invariant">Invariant</th>
                  <th scope="col" class="col-actor">Performed by</th>
                  <th scope="col" class="col-labels">Labels</th>
                </tr>
              </thead>
              <tbody>
                {#each failedInvariantsWithProtocols.slice(0, 10) as item}
                  {@const inv = item.invariant}
                  {@const proto = item.latestFailedProtocol}
                  {#if proto}
                    <tr class="interactive" onclick={() => navigate(`/protocol/run/${proto.id}`)}>
                      <td class="col-result">
                        <span class="run-link-cell-text" style="display: inline-flex; align-items: center; gap: var(--space-2);">
                          <span class="result result-{proto.result}" role="img" aria-label="Status: {proto.result}">{resultIcon(proto.result)}</span>
                          <span class="muted-text">{formatRelativeTime(proto.testedAt)}</span>
                        </span>
                        <div class="failing-since muted-text">{failingSinceLabel(inv)}</div>
                      </td>
                      <td class="col-severity">
                        <SeverityBadge severity={inv.severity} />
                      </td>
                      <td class="col-invariant">
                        <div class="inv-title">{inv.title}</div>
                        {#if proto.summary}
                          <div class="summary-preview preview-{proto.result}">
                            {summaryPreview(proto.summary)}
                          </div>
                        {:else}
                          <div class="inv-id muted-text">{inv.id}</div>
                        {/if}
                      </td>
                      <td class="col-actor">
                        <span class="actor">{proto.createdByDisplay || proto.createdBy}</span>
                      </td>
                      <td class="col-labels">
                        {#if proto.labels && Object.keys(proto.labels).length > 0}
                          <div class="labels-list">
                            {#each Object.entries(proto.labels) as [k, v]}
                              <span class="label-badge">{k}:{truncate(v, 15)}</span>
                            {/each}
                          </div>
                        {:else}
                          <span class="muted-text">—</span>
                        {/if}
                      </td>
                    </tr>
                  {/if}
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .dashboard-container {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    width: 100%;
  }

  .dashboard-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--space-8);
  }

  h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
    margin: 0;
    letter-spacing: -0.02em;
  }

  .title-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .subtitle {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin: 0;
  }

  /* KPI Grid */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-4);
    margin-bottom: var(--space-8);
  }

  /* Layout below KPIs */
  .dashboard-content {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .section-title {
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-text);
    margin-bottom: var(--space-4);
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .section-subtitle {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    font-weight: normal;
    margin-left: var(--space-2);
  }

  /* Pulse indicator */
  .pulse-red {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: inline-block;
    background: #ef4444;
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7);
    animation: pulse-red 2s infinite;
  }

  @keyframes pulse-red {
    0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); }
    70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
    100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }

  .muted-text {
    color: var(--color-text-muted);
  }

  /* Columns sizes and styles matching ProtocolList.svelte */
  .col-result {
    width: 150px;
  }

  .failing-since {
    font-size: var(--font-size-xs);
    margin-top: 2px;
    white-space: nowrap;
  }

  .col-severity {
    white-space: nowrap;
    width: 90px;
  }

  .col-invariant {
    width: auto;
  }

  .col-actor {
    width: 180px;
  }

  .col-labels {
    width: 320px;
  }

  /* Severity badge styling is managed by SeverityBadge.svelte */

  .summary-preview {
    font-size: var(--font-size-xs);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 500px;
  }

  .preview-failed {
    color: var(--color-error-text);
    font-weight: 500;
  }

  .inv-title {
    font-weight: 500;
  }

  .actor {
    font-weight: 500;
  }

  .labels-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-width: 320px;
  }

  .label-badge {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 3px;
    white-space: nowrap;
  }

  .result {
    font-weight: 600;
    margin-right: var(--space-1);
  }

  .result-passed {
    color: var(--color-success);
  }

  .result-failed {
    color: var(--color-error-text);
  }

  .result-not-testable {
    color: var(--color-warning);
  }

  /* Clean/Nominal State Banner */
  .clean-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--space-12) var(--space-6);
    border-radius: var(--radius);
    background: rgba(28, 30, 36, 0.2);
    border: 1px solid var(--color-border);
    text-align: center;
    position: relative;
    overflow: hidden;
  }

  .success-glow {
    position: absolute;
    width: 200px;
    height: 200px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(16, 185, 129, 0.06) 0%, rgba(16, 185, 129, 0) 70%);
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .success-icon {
    color: #10b981;
    margin-bottom: var(--space-4);
  }

  .clean-state h2 {
    font-size: var(--font-size-lg);
    font-weight: 600;
    margin-bottom: var(--space-2);
  }

  .clean-state p {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    max-width: 420px;
    line-height: 1.6;
    margin: 0;
  }

  /* Loader & Error styling */
  .loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--space-12) 0;
    color: var(--color-text-muted);
    gap: var(--space-4);
  }
  
  .spinner {
    width: 28px;
    height: 28px;
    border: 2px solid rgba(255, 255, 255, 0.05);
    border-top-color: var(--color-primary);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  .error-card {
    background: rgba(239, 68, 68, 0.05);
    border: 1px solid rgba(239, 68, 68, 0.15);
    border-radius: var(--radius);
    padding: var(--space-6);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }
</style>
