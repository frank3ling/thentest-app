<script lang="ts">
  import { fetchInvariants, type ListFilters } from '../lib/invariants'
  import { api } from '../lib/api'
  import type { Invariant, InvariantStatus, PaginationMeta } from '../lib/types'
  import { navigate } from '../lib/router.svelte'
  import { getLastSeenAt, markSeen } from '../lib/activity'
  import { formatDate, formatRelativeTime } from '../lib/date'
  import FilterBar from './common/FilterBar.svelte'
  import FilterSelect from './common/FilterSelect.svelte'
  import Button from './common/Button.svelte'
  import Pagination from './common/Pagination.svelte'
  import SeverityBadge from './common/SeverityBadge.svelte'

  interface Props {
    status: InvariantStatus
  }

  const { status }: Props = $props()

  const showLastCheck = $derived(status === 'active' || status === 'inactive')
  const showCreated = $derived(status === 'pending')
  const showArchivedAt = $derived(status === 'archived')
  const showFilters = $derived(status === 'active' || status === 'inactive')
  const showBatchReview = $derived(status === 'pending')

  let invariants = $state<Invariant[]>([])
  let meta = $state<PaginationMeta>({ total: 0, limit: 25, offset: 0, page: 1, totalPages: 1 })
  let loading = $state(true)
  let error = $state('')
  let lastSeenAt = $state<string | null>(null)
  let currentPage = $state(1)
  let limit = $state(25)

  // Batch review (REQ-UI-071, INV-UI-013) — Review tab only. Selection never
  // outlives the current page/tab; the human still authorizes every single
  // PATCH /status call, this just lets one click cover many of them.
  let selectedIds = $state<Set<string>>(new Set())
  let batchRunning = $state(false)
  let batchProgress = $state({ done: 0, total: 0 })
  let batchErrors = $state<string[]>([])
  const allSelected = $derived(invariants.length > 0 && invariants.every((i) => selectedIds.has(i.id)))
  const someSelected = $derived(selectedIds.size > 0 && !allSelected)

  function toggleSelectAll() {
    if (allSelected) {
      selectedIds = new Set()
    } else {
      selectedIds = new Set(invariants.map((i) => i.id))
    }
  }

  function toggleSelect(id: string) {
    const next = new Set(selectedIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    selectedIds = next
  }

  function clearSelection() {
    selectedIds = new Set()
    batchErrors = []
  }

  async function runBatch(targetStatus: 'active' | 'archived') {
    const ids = Array.from(selectedIds)
    if (ids.length === 0 || batchRunning) return
    batchRunning = true
    batchErrors = []
    batchProgress = { done: 0, total: ids.length }
    // Sequential, not Promise.all — one click still means one authorized call
    // per item (INV-UI-013), and sequential keeps the "n / total" progress
    // meaningful and avoids hitting the server with dozens of parallel writes.
    for (const id of ids) {
      try {
        await api(`/api/v1/invariants/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: targetStatus }),
        })
      } catch (e: any) {
        batchErrors = [...batchErrors, `${id}: ${e.message || 'failed'}`]
      }
      batchProgress = { done: batchProgress.done + 1, total: ids.length }
    }
    batchRunning = false
    selectedIds = new Set()
    await loadData(status, currentPage, buildFilters())
  }

  // Filters
  let filterSeverity = $state('')
  let filterResult = $state('')
  let filterNotTested = $state('')
  let filterLabelKey = $state('')
  let filterLabelValue = $state('')
  let availableLabelKeys = $state<string[]>([])
  let availableLabelValues = $state<string[]>([])
  const hasActiveFilters = $derived(!!filterSeverity || !!filterResult || !!filterNotTested || !!filterLabelKey)

  // Full facet map from the dedicated endpoint — complete across ALL invariants,
  // not just the current page (F-FE-052).
  let labelFacets = $state<Record<string, string[]>>({})

  $effect(() => {
    // Only react to status changes — reset filters and reload
    // eslint-disable-next-line no-unused-expressions
    status;
    currentPage = 1
    filterSeverity = ''
    filterResult = ''
    filterNotTested = ''
    filterLabelKey = ''
    filterLabelValue = ''
    clearSelection()
    loadData(status, 1, {})
    loadLabelFacets()
  })

  async function loadLabelFacets() {
    try {
      const res = await api<{ facets: Record<string, string[]> }>('/api/v1/invariants/labels')
      labelFacets = res.facets
      availableLabelKeys = Object.keys(res.facets).sort()
    } catch { /* facets are a progressive enhancement — filters stay usable without them */ }
  }

  function updateLabelValues() {
    if (!filterLabelKey) {
      availableLabelValues = []
      filterLabelValue = ''
      return
    }
    availableLabelValues = [...(labelFacets[filterLabelKey] ?? [])].sort()
  }

  function buildFilters(): ListFilters {
    const f: ListFilters = {}
    if (filterSeverity) f.severity = filterSeverity
    if (filterResult) f.lastResult = filterResult
    if (filterNotTested) f.notTestedSinceDays = Number(filterNotTested)
    if (filterLabelKey && filterLabelValue) f.labels = { [filterLabelKey]: filterLabelValue }
    return f
  }

  async function loadData(s: InvariantStatus, page: number, filters: ListFilters) {
    loading = true
    error = ''
    lastSeenAt = getLastSeenAt(s)
    try {
      const res = await fetchInvariants(s, page, filters, limit)
      invariants = res.data
      meta = res.meta
    } catch (e: any) {
      error = e.message || 'Failed to load'
      invariants = []
    } finally {
      loading = false
      markSeen(s)
    }
  }

  function applyFilters() {
    currentPage = 1
    loadData(status, 1, buildFilters())
  }

  function applyLabelFilter(key: string, val: string) {
    filterLabelKey = key
    updateLabelValues()
    if (!availableLabelValues.includes(val)) {
      availableLabelValues = [...availableLabelValues, val].sort()
    }
    filterLabelValue = val
    applyFilters()
  }

  function clearFilters() {
    filterSeverity = ''
    filterResult = ''
    filterNotTested = ''
    filterLabelKey = ''
    filterLabelValue = ''
    availableLabelValues = []
    currentPage = 1
    loadData(status, 1, {})
  }

  function isNew(inv: Invariant): boolean {
    if (!lastSeenAt) return false
    return inv.createdAt > lastSeenAt
  }

  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }

  function statementPreview(statement: string): string {
    if (!statement) return ''
    // First sentence (up to first period, question mark, or exclamation)
    const match = statement.match(/^[^.!?]+[.!?]?/)
    return match ? match[0].trim() : statement.slice(0, 120)
  }

  const statusTitles: Record<InvariantStatus, string> = {
    pending: 'Review Invariants',
    active: 'Active Invariants',
    inactive: 'Inactive Invariants',
    archived: 'Archived Invariants',
  }
  const pageTitle = $derived(statusTitles[status])

  const statusDescriptions: Record<InvariantStatus, string> = {
    pending: 'Invariants awaiting Human-In-The-Loop (HITL) review and activation.',
    active: 'Currently active assertions monitored by automated verification agents.',
    inactive: 'Deactivated assertions that are temporarily excluded from verification runs.',
    archived: 'Retired invariants kept for historical reference and audit compliance.',
  }
  const pageDescription = $derived(statusDescriptions[status])
</script>

<div class="list-container">
  <div class="list-header">
    <h1>{pageTitle}</h1>
    <p class="subtitle">{pageDescription}</p>
  </div>

  {#if showFilters}
    <FilterBar>
      <FilterSelect
        bind:value={filterResult}
        options={[
          { value: 'passed', label: 'Passed' },
          { value: 'failed', label: 'Failed' },
          { value: 'not-testable', label: 'Not testable' }
        ]}
        ariaLabel="Filter by result"
        placeholder="Result"
        onchange={applyFilters}
      />

      <FilterSelect
        bind:value={filterNotTested}
        options={[
          { value: '7', label: '> 7 days' },
          { value: '14', label: '> 14 days' },
          { value: '30', label: '> 30 days' }
        ]}
        ariaLabel="Filter by testing recency"
        placeholder="Not tested since"
        onchange={applyFilters}
      />

      <FilterSelect
        bind:value={filterSeverity}
        options={[
          { value: 'critical', label: 'Critical' },
          { value: 'high', label: 'High' },
          { value: 'medium', label: 'Medium' },
          { value: 'low', label: 'Low' }
        ]}
        ariaLabel="Filter by severity"
        placeholder="Severity"
        onchange={applyFilters}
      />

      <FilterSelect
        bind:value={filterLabelKey}
        options={availableLabelKeys.map(k => ({ value: k, label: k }))}
        ariaLabel="Filter by label key"
        placeholder="Label"
        onchange={() => { updateLabelValues(); applyFilters() }}
      />

      {#if filterLabelKey && availableLabelValues.length > 0}
        <FilterSelect
          bind:value={filterLabelValue}
          options={availableLabelValues.map(v => ({ value: v, label: v }))}
          ariaLabel="Filter by label value"
          placeholder="= any"
          onchange={applyFilters}
        />
      {/if}

      <Button size="small" variant="secondary" onclick={clearFilters}>Reset</Button>
    </FilterBar>
  {/if}

  {#if showBatchReview && selectedIds.size > 0}
    <div class="batch-bar" role="toolbar" aria-label="Batch review actions">
      <span class="batch-count">{selectedIds.size} selected</span>
      {#if batchRunning}
        <span class="muted">Processing {batchProgress.done} / {batchProgress.total}…</span>
      {:else}
        <Button size="small" variant="primary" onclick={() => runBatch('active')}>Activate</Button>
        <Button size="small" variant="secondary" onclick={() => runBatch('archived')}>Archive</Button>
        <Button size="small" variant="ghost" onclick={clearSelection}>Cancel</Button>
      {/if}
    </div>
  {/if}

  {#if batchErrors.length > 0}
    <p class="empty error-text batch-error-summary">
      {batchErrors.length} von {batchProgress.total} fehlgeschlagen: {batchErrors.join('; ')}
    </p>
  {/if}

  {#if loading}
    <div class="table-wrap">
      <table aria-label="Loading invariants">
        <thead>
          <tr>
            {#if showBatchReview}
              <th scope="col" class="col-checkbox"></th>
            {/if}
            {#if showLastCheck}
              <th scope="col" class="col-last-check">Last Check</th>
            {/if}
            {#if showCreated}
              <th scope="col" class="col-created">Created</th>
            {/if}
            {#if showArchivedAt}
              <th scope="col" class="col-archived">Archived</th>
            {/if}
            <th scope="col" class="col-severity">Severity</th>
            <th scope="col" class="col-title">Title</th>
            <th scope="col" class="col-labels">Labels</th>
          </tr>
        </thead>
        <tbody>
          {#each Array(5) as _}
            <tr class="skeleton-row">
              {#if showLastCheck || showCreated || showArchivedAt}
                <td>
                  <div class="skeleton-bar skeleton-text-short"></div>
                </td>
              {/if}
              <td class="col-severity">
                <div class="skeleton-bar skeleton-badge"></div>
              </td>
              <td class="col-title">
                <div class="skeleton-bar skeleton-text"></div>
                <div class="skeleton-bar skeleton-text-desc"></div>
              </td>
              <td class="col-labels">
                <div class="skeleton-labels">
                  <div class="skeleton-bar skeleton-label-chip"></div>
                  <div class="skeleton-bar skeleton-label-chip"></div>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if error}
    <p class="empty error-text">{error}</p>
  {:else}
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            {#if showBatchReview}
              <th scope="col" class="col-checkbox">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  checked={allSelected}
                  indeterminate={someSelected}
                  onclick={(e) => e.stopPropagation()}
                  onchange={toggleSelectAll}
                />
              </th>
            {/if}
            {#if showLastCheck}
              <th scope="col" class="col-last-check">Last Check</th>
            {/if}
            {#if showCreated}
              <th scope="col" class="col-created">Created</th>
            {/if}
            {#if showArchivedAt}
              <th scope="col" class="col-archived">Archived</th>
            {/if}
            <th scope="col" class="col-severity">Severity</th>
            <th scope="col" class="col-title">Title</th>
            <th scope="col" class="col-labels">Labels</th>
          </tr>
        </thead>
        <tbody>
          {#each invariants as inv (inv.id)}
            <tr class="interactive">
              {#if showBatchReview}
                <td class="col-checkbox">
                  <input
                    type="checkbox"
                    aria-label="Select {inv.title}"
                    checked={selectedIds.has(inv.id)}
                    onclick={(e) => e.stopPropagation()}
                    onchange={() => toggleSelect(inv.id)}
                  />
                </td>
              {/if}
              {#if showLastCheck}
                <td class="col-last-check">
                  {#if inv.lastResult && inv.lastTestedAt}
                    <span class="result result-{inv.lastResult}" role="img" aria-label="Status: {inv.lastResult}">{resultIcon(inv.lastResult)}</span>
                    <span class="muted">{formatRelativeTime(inv.lastTestedAt)}</span>
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
              {/if}
              {#if showCreated}
                <td class="col-created muted">{formatRelativeTime(inv.createdAt)}</td>
              {/if}
              {#if showArchivedAt}
                <td class="col-archived muted">{formatRelativeTime(inv.updatedAt)}</td>
              {/if}
              <td class="col-severity">
                <SeverityBadge severity={inv.severity} />
              </td>
              <td class="col-title">
                {#if isNew(inv)}
                  <span class="new-marker">NEW</span>
                {/if}
                <!-- Real link (F-FE-048); .row-link stretches over the whole row via
                     CSS so the row stays clickable without breaking table semantics. -->
                <a
                  href={`/inv/${inv.id}`}
                  class="row-link title-text"
                  onclick={(e) => { e.preventDefault(); navigate(`/inv/${inv.id}`) }}
                >{inv.title}</a>
                {#if inv.statement}
                  <div class="statement-preview">{statementPreview(inv.statement)}</div>
                {/if}
              </td>
              <td class="col-labels">
                {#if inv.labels && Object.keys(inv.labels).length > 0}
                  <div class="labels-list">
                    {#each Object.entries(inv.labels) as [key, value]}
                      <button
                        class="label-chip"
                        class:active={filterLabelKey === key && filterLabelValue === value}
                        onclick={(e) => { e.stopPropagation(); applyLabelFilter(key, value) }}
                        title="Filter by label {key}:{value}"
                      >
                        {key}{value ? `=${value}` : ''}
                      </button>
                    {/each}
                  </div>
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if invariants.length === 0}
      <p class="empty">No invariants match the current filters.</p>
    {/if}

    <Pagination
      page={currentPage}
      totalPages={meta.totalPages}
      total={meta.total}
      unit="items"
      scrollTargetSelector=".list-container"
      onchange={(p) => { currentPage = p; clearSelection(); loadData(status, p, buildFilters()) }}
    />
  {/if}
</div>

<style>
  .list-container {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    width: 100%;
  }

  .list-header {
    margin-bottom: var(--space-6);
  }

  .list-header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .subtitle {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin: var(--space-1) 0 0 0;
  }

  .empty {
    color: var(--color-text-muted);
    padding: var(--space-8) 0;
    text-align: center;
  }

  .error-text {
    color: var(--color-error);
  }

  .table-wrap {
    overflow-x: auto;
  }

  table {
    table-layout: fixed;
  }

  td {
    vertical-align: top;
  }



  .col-last-check, .col-created, .col-archived {
    width: 150px;
  }

  .col-checkbox {
    width: 36px;
  }

  /* Same reason as .label-chip below: tr.interactive's row-wide click overlay
     (.row-link::after) is absolutely positioned and paints above static
     content, so the checkbox needs its own stacking context to stay clickable. */
  .col-checkbox input {
    position: relative;
    z-index: 1;
    cursor: pointer;
  }

  .batch-bar {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    margin-bottom: var(--space-4);
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .batch-count {
    font-weight: 600;
    color: var(--color-text);
  }

  .batch-error-summary {
    color: var(--color-error);
    text-align: left;
    padding: var(--space-2) 0;
  }

  .col-severity {
    white-space: nowrap;
    width: 80px;
  }

  /* Severity badges styling is now managed by SeverityBadge.svelte */

  /* Labels */
  .col-labels {
    white-space: normal;
    max-width: 200px;
    overflow: hidden;
  }

  .labels-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .label-chip {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: 11px;
    /* Tappable filter control — enlarge hit area without exploding row height. */
    padding: 6px 10px;
    border-radius: 3px;
    cursor: pointer;
    transition: all 120ms ease;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
    display: inline-block;
  }

  .label-chip:hover {
    color: var(--color-text);
    border-color: rgba(255, 255, 255, 0.2);
    background: var(--color-surface-hover, rgba(255, 255, 255, 0.05));
  }

  .label-chip.active {
    background: rgba(224, 115, 72, 0.15);
    color: var(--color-primary);
    border-color: rgba(224, 115, 72, 0.3);
  }

  .muted {
    color: var(--color-text-muted);
  }

  .col-title {
    width: auto;
    overflow: hidden;
  }

  .title-text {
    font-weight: 500;
  }

  /* Row-as-link (F-FE-048): the anchor lives in the title cell but its ::after
     stretches over the whole positioned row, so a click anywhere navigates while
     the markup stays a real link and a semantic table row. */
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
  /* Keep the label filter chips clickable above the row overlay. */
  .label-chip {
    position: relative;
    z-index: 1;
  }

  .statement-preview {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 400px;
    margin-top: 2px;
  }

  .new-marker {
    display: inline-block;
    font-size: 10px;
    font-weight: 600;
    color: var(--color-secondary);
    margin-right: var(--space-1);
    vertical-align: middle;
  }



  /* Last check result */
  .result {
    font-weight: 600;
    margin-right: var(--space-1);
  }

  .result-passed {
    color: var(--color-success);
  }

  .result-failed {
    color: var(--color-error);
  }

  .result-not-testable {
    color: var(--color-warning);
  }

  /* Pagination */




  /* Skeleton Loading Styles */
  .skeleton-row td {
    padding: var(--space-4) var(--space-3);
    vertical-align: middle;
  }
  .skeleton-bar {
    background: linear-gradient(90deg, var(--color-surface) 25%, var(--color-surface-raised) 50%, var(--color-surface) 75%);
    background-size: 200% 100%;
    animation: loading-skeleton 1.5s infinite linear;
    border-radius: var(--radius-sm, 3px);
  }
  .skeleton-text {
    width: 60%;
    height: 16px;
  }
  .skeleton-text-desc {
    width: 40%;
    margin-top: var(--space-2);
    height: 12px;
  }
  .skeleton-text-short {
    width: 80px;
    height: 16px;
  }
  .skeleton-badge {
    width: 65px;
    height: 20px;
    border-radius: 3px;
  }
  .skeleton-labels {
    display: flex;
    gap: var(--space-1);
  }
  .skeleton-label-chip {
    width: 50px;
    height: 18px;
    border-radius: 3px;
  }
  @keyframes loading-skeleton {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }
</style>
