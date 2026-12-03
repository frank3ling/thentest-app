<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import { formatRelativeTime } from '../lib/date'
  import { resultIcon } from '../lib/format'
  import LabelChips from './common/LabelChips.svelte'
  import SkeletonRows from './common/SkeletonRows.svelte'
  import { withLabelValue } from '../lib/labels'
  import type { Invariant, PaginationMeta, ProtocolEntry } from '../lib/types'
  import FilterBar from './common/FilterBar.svelte'
  import FilterSelect from './common/FilterSelect.svelte'
  import Button from './common/Button.svelte'
  import Pagination from './common/Pagination.svelte'
  import SeverityBadge from './common/SeverityBadge.svelte'

  interface Props {
    invariantId?: string
  }

  interface ProtocolResponse {
    data: ProtocolEntry[]
    meta: PaginationMeta
  }

  const { invariantId }: Props = $props()

  // State
  let entries = $state<ProtocolEntry[]>([])
  // Title of the invariant named by the route filter, for the "Showing checks only for" hint.
  let filteredTitle = $state('')
  let total = $state(0)
  let page = $state(1)
  // REQ-UI-018: 50 entries per page.
  let limit = $state(50)
  let totalPages = $state(1)
  let loading = $state(true)
  let error = $state('')

  // Filters
  let filterResult = $state<'all' | 'passed' | 'failed' | 'not-testable'>('all')
  let filterTimeframe = $state<'all' | '24h' | '7d' | '30d'>('all')
  let filterSeverity = $state<'all' | 'critical' | 'high' | 'medium' | 'low'>('all')
  let filterLabelKey = $state('')
  let filterLabelValue = $state('')

  let availableLabelKeys = $state<string[]>([])
  let availableLabelValues = $state<string[]>([])

  async function loadFilterMetadata() {
    try {
      const params = new URLSearchParams({ limit: '200' })
      if (invariantId) {
        params.set('invariantId', invariantId)
      }
      const res = await api<ProtocolResponse>(`/api/v1/protocol?${params}`)

      const labelKeys = new Set<string>()
      res.data.forEach(entry => {
        if (entry.labels) {
          Object.keys(entry.labels).forEach(k => labelKeys.add(k))
        }
      })
      availableLabelKeys = [...labelKeys].sort()
    } catch { /* ignore */ }
  }

  onMount(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const resParam = searchParams.get('result')
    if (resParam === 'passed' || resParam === 'failed' || resParam === 'not-testable') {
      filterResult = resParam as any
    }
    loadFilterMetadata()
  })

  // The hint above the table names the filtered invariant. Its title comes with every entry; an
  // invariant without entries is looked up on its own.
  $effect(() => {
    loadFilteredTitle(invariantId)
  })

  async function loadFilteredTitle(id: string | undefined) {
    filteredTitle = ''
    if (!id) return
    try {
      const inv = await api<Invariant>(`/api/v1/invariants/${id}`)
      if (id === invariantId) filteredTitle = inv.title
    } catch { /* the hint falls back to the ID */ }
  }

  // Load logic
  async function loadData() {
    loading = true
    error = ''
    try {
      const offset = (page - 1) * limit
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })

      if (invariantId) {
        params.set('invariantId', invariantId)
      }

      if (filterResult !== 'all') {
        params.set('result', filterResult)
      }

      if (filterSeverity !== 'all') {
        params.set('severity', filterSeverity)
      }

      // Timeframe logic
      if (filterTimeframe === '24h') {
        const time = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
        params.set('testedAfter', time)
      } else if (filterTimeframe === '7d') {
        const time = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
        params.set('testedAfter', time)
      } else if (filterTimeframe === '30d') {
        const time = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
        params.set('testedAfter', time)
      }

      // Label filter logic
      if (filterLabelKey && filterLabelValue) {
        params.set(`labels.${filterLabelKey}`, filterLabelValue)
      }

      const res = await api<ProtocolResponse>(`/api/v1/protocol?${params}`)
      entries = res.data
      total = res.meta.total
      totalPages = res.meta.totalPages
    } catch (e: any) {
      error = e.message || 'Failed to load protocol entries.'
      entries = []
    } finally {
      loading = false
    }
  }

  // Filter actions
  function handleFilterResult(resType: typeof filterResult) {
    filterResult = resType
    page = 1
  }

  function handleFilterTimeframe() {
    page = 1
  }

  function handleFilterSeverity(sevType: typeof filterSeverity) {
    filterSeverity = sevType
    page = 1
  }

  function updateLabelValues() {
    if (!filterLabelKey) {
      availableLabelValues = []
      filterLabelValue = ''
      return
    }
    const values = new Set<string>()
    entries.forEach(entry => {
      if (entry.labels && entry.labels[filterLabelKey]) {
        values.add(entry.labels[filterLabelKey])
      }
    })
    availableLabelValues = [...values].sort()
    filterLabelValue = ''
  }

  function applyLabelFilter(key: string, val: string) {
    filterLabelKey = key
    updateLabelValues()
    availableLabelValues = withLabelValue(availableLabelValues, val)
    filterLabelValue = val
    page = 1
  }

  function clearAllFilters() {
    filterResult = 'all'
    filterTimeframe = 'all'
    filterSeverity = 'all'
    filterLabelKey = ''
    filterLabelValue = ''
    availableLabelValues = []
    page = 1
  }

  // page navigation is now handled by the Pagination component

  // Effect to automatically run loadData on filter/page changes
  $effect(() => {
    // Track dependency states
    // eslint-disable-next-line no-unused-expressions
    page;
    // eslint-disable-next-line no-unused-expressions
    filterResult;
    // eslint-disable-next-line no-unused-expressions
    filterTimeframe;
    // eslint-disable-next-line no-unused-expressions
    filterSeverity;
    // eslint-disable-next-line no-unused-expressions
    filterLabelKey;
    // eslint-disable-next-line no-unused-expressions
    filterLabelValue;
    // eslint-disable-next-line no-unused-expressions
    invariantId;

    loadData()
  })

  // severity label formatting is now handled inside SeverityBadge.svelte

  const hasActiveFilters = $derived(
    filterResult !== 'all' || filterTimeframe !== 'all' || filterSeverity !== 'all' || !!filterLabelKey,
  )

  function summaryPreview(summary: string | null): string {
    if (!summary) return ''
    const clean = summary
      .replace(/[#*`_]/g, '')
      .replace(/\n+/g, ' ')
      .trim()
    return clean.length > 80 ? clean.slice(0, 80) + '...' : clean
  }
</script>

<div class="protocol-container">
  <div class="protocol-header">
    <h1>Verification Protocol</h1>
    <p class="subtitle">Immutable audit trail of check results, agents activity, and systems invariant validation.</p>
  </div>

  <FilterBar>
    <FilterSelect
      id="filter-result"
      bind:value={filterResult}
      emptyValue="all"
      options={[
        { value: 'passed', label: 'Passed' },
        { value: 'failed', label: 'Failed' },
        { value: 'not-testable', label: 'Not Testable' }
      ]}
      ariaLabel="Filter by result"
      placeholder="Result"
      onchange={() => handleFilterResult(filterResult)}
    />

    <FilterSelect
      id="filter-time"
      bind:value={filterTimeframe}
      emptyValue="all"
      options={[
        { value: '24h', label: 'Last 24 hours' },
        { value: '7d', label: 'Last 7 days' },
        { value: '30d', label: 'Last 30 days' }
      ]}
      ariaLabel="Filter by timeframe"
      placeholder="Timeframe"
      onchange={handleFilterTimeframe}
    />

    <FilterSelect
      id="filter-severity"
      bind:value={filterSeverity}
      emptyValue="all"
      options={[
        { value: 'critical', label: 'Critical' },
        { value: 'high', label: 'High' },
        { value: 'medium', label: 'Medium' },
        { value: 'low', label: 'Low' }
      ]}
      ariaLabel="Filter by severity"
      placeholder="Severity"
      onchange={() => handleFilterSeverity(filterSeverity)}
    />

    <FilterSelect
      id="filter-label-key"
      bind:value={filterLabelKey}
      options={availableLabelKeys.map(k => ({ value: k, label: k }))}
      ariaLabel="Filter by label key"
      placeholder="Label"
      onchange={updateLabelValues}
    />

    {#if filterLabelKey && availableLabelValues.length > 0}
      <FilterSelect
        id="filter-label-val"
        bind:value={filterLabelValue}
        options={availableLabelValues.map(v => ({ value: v, label: v }))}
        ariaLabel="Filter by label value"
        placeholder="= any"
      />
    {/if}

    <Button size="small" variant="secondary" onclick={() => { clearAllFilters(); if(invariantId) navigate('/protocol'); }}>Reset</Button>
  </FilterBar>

  <!-- Invariant specific header indicator -->
  {#if invariantId}
    <div class="invariant-filter-indicator alert-info">
      <span>Showing checks only for invariant: <strong>{filteredTitle || entries[0]?.invariantTitle || invariantId}</strong> ({invariantId})</span>
      <button onclick={() => navigate('/protocol')} class="close-indicator" title="Show all invariants">Show all invariants</button>
    </div>
  {/if}

  {#if loading}
    <div class="table-wrapper">
      <table aria-label="Loading verification protocol">
        <thead>
          <tr>
            <th scope="col" class="col-result">Result</th>
            <th scope="col" class="col-severity">Severity</th>
            <th scope="col" class="col-invariant">Invariant</th>
            <th scope="col" class="col-actor">Performed by</th>
            <th scope="col" class="col-labels">Labels</th>
          </tr>
        </thead>
        <SkeletonRows
          variant="protocol"
          cells={[
            { kind: 'result', class: 'col-result' },
            { kind: 'badge', class: 'col-severity' },
            { kind: 'title', class: 'col-invariant' },
            { kind: 'short', class: 'col-actor' },
            { kind: 'labels', class: 'col-labels' },
          ]}
        />
      </table>
    </div>
  {:else if error}
    <div class="alert error" role="alert" aria-live="polite">{error}</div>
  {:else if entries.length === 0}
    <p class="empty-state">{hasActiveFilters ? 'No verification checks found matching the selected filters.' : 'No results reported yet.'}</p>
  {:else}
    <div class="table-wrapper">
      <table aria-label="Verification Protocol Log">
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
          {#each entries as entry (entry.id)}
            <tr class="interactive">
              <td class="col-result">
                <span class="run-link-cell-text" style="display: inline-flex; align-items: center; gap: var(--space-2);">
                  <span class="result result-{entry.result}" role="img" aria-label="Status: {entry.result}">{resultIcon(entry.result)}</span>
                  <span class="muted">{formatRelativeTime(entry.testedAt)}</span>
                </span>
              </td>
              <td class="col-severity">
                {#if entry.invariantSeverity}
                  <SeverityBadge severity={entry.invariantSeverity} />
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
              <td class="col-invariant">
                <!-- Real link (F-FE-048): its ::after stretches over the whole row, so the row stays
                     clickable while the label badges stay buttons of their own. -->
                <a
                  href={`/protocol/run/${entry.id}`}
                  class="row-link inv-title"
                  onclick={(e) => { e.preventDefault(); navigate(`/protocol/run/${entry.id}`) }}
                >{entry.invariantTitle || entry.invariantId}</a>
                {#if entry.summary}
                  <div class="summary-preview preview-{entry.result}">
                    {summaryPreview(entry.summary)}
                  </div>
                {:else}
                  <div class="inv-id muted">{entry.invariantId}</div>
                {/if}
              </td>
              <td class="col-actor">
                <span class="actor">{entry.createdByDisplay || entry.createdBy}</span>
              </td>
              <td class="col-labels">
                <LabelChips
                  variant="badge"
                  labels={entry.labels}
                  activeKey={filterLabelKey}
                  activeValue={filterLabelValue}
                  onselect={applyLabelFilter}
                />
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <!-- Pagination -->
    <Pagination
      page={page}
      totalPages={totalPages}
      total={total}
      unit="runs"
      scrollTargetSelector=".protocol-container"
      onchange={(p) => page = p}
    />
  {/if}
</div>


<style>
  td {
    vertical-align: top;
  }

  .protocol-container {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    width: 100%;
  }

  .protocol-header {
    margin-bottom: var(--space-6);
  }

  .protocol-header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    color: var(--color-text);
  }

  .subtitle {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin-top: var(--space-1);
  }

  /* Invariant Filter Indicator */
  .invariant-filter-indicator {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    margin-bottom: var(--space-4);
    font-size: var(--font-size-sm);
  }
  .alert-info {
    background: color-mix(in srgb, var(--color-info) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-info) 20%, transparent);
    color: var(--color-info);
  }
  .close-indicator {
    background: transparent;
    border: none;
    color: var(--color-info);
    text-decoration: underline;
    cursor: pointer;
    font-size: var(--font-size-xs);
    font-weight: 500;
  }

  .empty-state {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    text-align: center;
    padding: var(--space-8) 0;
  }

  .alert {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    font-size: var(--font-size-sm);
    margin-bottom: var(--space-4);
  }
  .alert.error {
    background: color-mix(in srgb, var(--color-error) 15%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-error) 25%, transparent);
    color: var(--color-error-text);
  }

  /* Fixed layout so the table fits the 1024px minimum width next to the navigation (F-FE-080):
     the invariant column takes the rest and truncates. Below that width (browser zoom,
     REQ-A11Y-004) the side columns shrink with the table instead of squeezing the invariant
     column to a few pixels (F-FE-084). Percentages, because browsers ignore min()/max-width on
     table columns; at 1024px they come out at about the former 130/140/190px. */
  table {
    table-layout: fixed;
    /* Below this the wrapper scrolls instead of the invariant column breaking after every
       character (REQ-A11Y-004/-017, PR-129); under the 552px wrapper at 640 CSS-px. */
    min-width: 540px;
  }

  .col-result {
    width: 16%;
  }

  .col-severity {
    white-space: nowrap;
    width: 96px; /* the widest badge ("Critical") needs it at every width */
  }

  .col-invariant {
    width: auto;
  }

  .col-actor {
    width: 17%;
    overflow-wrap: anywhere;
  }

  .col-labels {
    width: 22%;
  }

  /* Severity badges styling is now managed by SeverityBadge.svelte */

  .summary-preview {
    font-size: var(--font-size-xs);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .preview-failed {
    color: var(--color-error-text);
    font-weight: 500;
  }

  .preview-not-testable {
    color: var(--color-warning);
  }

  .preview-passed {
    color: var(--color-text-muted);
  }

  .result {
    font-weight: 600;
    margin-right: var(--space-1);
  }

  /* Table styles are global */
  .status-indicator-badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 4px;
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-align: center;
  }
  .status-indicator-badge.passed {
    background: color-mix(in srgb, var(--color-success) 15%, transparent);
    color: var(--color-success);
  }
  .status-indicator-badge.failed {
    background: color-mix(in srgb, var(--color-error) 15%, transparent);
    color: var(--color-error-text);
  }
  .status-indicator-badge.not-testable {
    background: color-mix(in srgb, var(--color-warning) 15%, transparent);
    color: var(--color-warning);
  }

  .relative-time {
    font-weight: 500;
  }

  .inv-title {
    display: block;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  /* Row-as-link (F-FE-048): the anchor lives in the invariant cell, its ::after covers the whole
     positioned row. */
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
  .inv-id {
    font-size: var(--font-size-xs);
    margin-top: 2px;
  }

  .actor {
    font-weight: 500;
  }







  /* Skeleton Loading Styles */
</style>
