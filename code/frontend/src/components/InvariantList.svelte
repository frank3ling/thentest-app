<script lang="ts">
  import { fetchInvariants, type ListFilters } from '../lib/invariants'
  import type { Invariant, InvariantStatus, PaginationMeta } from '../lib/types'
  import { navigate } from '../lib/router.svelte'
  import { getLastSeenAt, markSeen } from '../lib/activity.svelte'
  import { formatDate, formatRelativeTime } from '../lib/date'
  import FilterBar from './common/FilterBar.svelte'
  import FilterSelect from './common/FilterSelect.svelte'
  import Button from './common/Button.svelte'

  interface Props {
    status: InvariantStatus
  }

  const { status }: Props = $props()

  const showLastCheck = $derived(status === 'active' || status === 'inactive')
  const showCreated = $derived(status === 'pending')
  const showArchivedAt = $derived(status === 'archived')
  const showFilters = $derived(status === 'active' || status === 'inactive')

  let invariants = $state<Invariant[]>([])
  let meta = $state<PaginationMeta>({ total: 0, limit: 50, offset: 0, page: 1, totalPages: 1 })
  let loading = $state(true)
  let error = $state('')
  let lastSeenAt = $state<string | null>(null)
  let currentPage = $state(1)
  let limit = $state(50)

  // Filters
  let filterSeverity = $state('')
  let filterResult = $state('')
  let filterNotTested = $state('')
  let filterLabelKey = $state('')
  let filterLabelValue = $state('')
  let availableLabelKeys = $state<string[]>([])
  let availableLabelValues = $state<string[]>([])
  const hasActiveFilters = $derived(!!filterSeverity || !!filterResult || !!filterNotTested || !!filterLabelKey)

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
    loadData(status, 1, {})
    loadLabelKeys(status)
  })

  async function loadLabelKeys(s: InvariantStatus) {
    try {
      const res = await fetchInvariants(s, 1, {}, 200)
      const keys = new Set<string>()
      res.data.forEach(inv => {
        if (inv.labels) Object.keys(inv.labels).forEach(k => keys.add(k))
      })
      availableLabelKeys = [...keys].sort()
    } catch { /* ignore */ }
  }

  function updateLabelValues() {
    if (!filterLabelKey) {
      availableLabelValues = []
      filterLabelValue = ''
      return
    }
    // Collect values for chosen key from current data
    const values = new Set<string>()
    invariants.forEach(inv => {
      if (inv.labels && inv.labels[filterLabelKey]) values.add(inv.labels[filterLabelKey])
    })
    availableLabelValues = [...values].sort()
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

  function goToPage(page: number) {
    currentPage = page
    loadData(status, page, buildFilters())
    // Scroll to top of list
    document.querySelector('.list-container')?.scrollIntoView({ behavior: 'smooth' })
  }

  function isNew(inv: Invariant): boolean {
    if (!lastSeenAt) return false
    return inv.createdAt > lastSeenAt
  }





  function severityLabel(s: string): string {
    const map: Record<string, string> = {
      critical: 'Critical',
      high: 'High',
      medium: 'Medium',
      low: 'Low',
    }
    return map[s] || s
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

  {#if loading}
    <div class="table-wrap">
      <table aria-label="Loading invariants">
        <thead>
          <tr>
            {#if showLastCheck}
              <th class="col-last-check">Last Check</th>
            {/if}
            {#if showCreated}
              <th class="col-created">Created</th>
            {/if}
            {#if showArchivedAt}
              <th class="col-archived">Archived</th>
            {/if}
            <th class="col-severity">Severity</th>
            <th class="col-title">Title</th>
            <th class="col-labels">Labels</th>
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
            {#if showLastCheck}
              <th class="col-last-check">Last Check</th>
            {/if}
            {#if showCreated}
              <th class="col-created">Created</th>
            {/if}
            {#if showArchivedAt}
              <th class="col-archived">Archived</th>
            {/if}
            <th class="col-severity">Severity</th>
            <th class="col-title">Title</th>
            <th class="col-labels">Labels</th>
          </tr>
        </thead>
        <tbody>
          {#each invariants as inv (inv.id)}
            <tr
              role="link"
              tabindex="0"
              class="interactive"
              onclick={() => navigate(`/inv/${inv.id}`)}
              onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/inv/${inv.id}`); } }}
            >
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
                <span class="severity-badge severity-{inv.severity}">{severityLabel(inv.severity)}</span>
              </td>
              <td class="col-title">
                {#if isNew(inv)}
                  <span class="new-marker">NEW</span>
                {/if}
                <span class="title-text">{inv.title}</span>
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

    <div class="pagination-controls">
      <div class="limit-selector">
        <label for="limit-select">Show:</label>
        <select id="limit-select" value={limit} onchange={(e) => { limit = Number(e.currentTarget.value); currentPage = 1; loadData(status, 1, buildFilters()) }}>
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
      </div>
      {#if meta.totalPages > 1}
        <div class="pagination">
          <button
            class="page-btn"
            disabled={currentPage <= 1}
            onclick={() => goToPage(currentPage - 1)}
          >← Prev</button>
          <span class="page-info">{currentPage} / {meta.totalPages} · {meta.total} items</span>
          <button
            class="page-btn"
            disabled={currentPage >= meta.totalPages}
            onclick={() => goToPage(currentPage + 1)}
          >Next →</button>

          <div class="page-jump">
            <label for="jump-page">Go to:</label>
            <input 
              id="jump-page"
              type="number"
              min={1}
              max={meta.totalPages}
              value={currentPage}
              onchange={(e) => {
                const val = Number(e.currentTarget.value);
                if (val >= 1 && val <= meta.totalPages) {
                  goToPage(val);
                }
              }}
            />
          </div>
        </div>
      {/if}
    </div>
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
    overflow-x: hidden;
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

  .col-severity {
    white-space: nowrap;
    width: 80px;
  }

  /* Severity badges */
  .severity-badge {
    display: inline-block;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px 2px 7px;
    border-radius: 3px;
    border-left: 3px solid currentColor;
    background: var(--color-surface);
    color: var(--color-text);
  }

  .severity-critical {
    border-left-color: #dc2626;
    background: rgba(220, 38, 38, 0.12);
    color: #fca5a5;
  }

  .severity-high {
    border-left-color: #ea580c;
    background: rgba(234, 88, 12, 0.15);
    color: #fed7aa;
  }

  .severity-medium {
    border-left-color: #ca8a04;
    background: rgba(202, 138, 4, 0.15);
    color: #fef08a;
  }

  .severity-low {
    border-left-color: #a1a1aa;
    background: rgba(161, 161, 170, 0.12);
    color: #e4e4e7;
  }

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
    padding: 1px 5px;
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
  .pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: var(--space-4) 0;
  }

  .page-btn {
    background: transparent;
    border: 1px solid var(--color-border);
    color: var(--color-text);
    padding: 10px 20px;
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius);
    font-size: var(--font-size-sm);
    font-weight: 500;
    cursor: pointer;
    transition: border-color 150ms ease, color 150ms ease;
  }

  .page-btn:hover:not(:disabled) {
    border-color: var(--color-primary);
    color: var(--color-primary);
  }

  .page-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .page-info {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    min-width: 60px;
    text-align: center;
  }

  .pagination-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    margin-top: var(--space-6);
    flex-wrap: wrap;
  }

  .limit-selector {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .limit-selector select {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    color: var(--color-text);
    border-radius: var(--radius);
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-sm);
    outline: none;
    cursor: pointer;
  }

  .limit-selector select:focus {
    border-color: var(--color-primary);
  }

  .pagination {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    flex-wrap: wrap;
  }

  .page-jump {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin-left: var(--space-4);
  }

  .page-jump input {
    width: 60px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    color: var(--color-text);
    border-radius: var(--radius);
    padding: var(--space-1) var(--space-2);
    font-size: var(--font-size-sm);
    text-align: center;
    outline: none;
  }

  .page-jump input:focus {
    border-color: var(--color-primary);
  }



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
