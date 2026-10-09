<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import { formatRelativeTime } from '../lib/date'
  import { describeHidden, visibleLabels } from '../lib/labels'
  import type { Invariant } from '../lib/types'
  import FilterBar from './common/FilterBar.svelte'
  import FilterSelect from './common/FilterSelect.svelte'
  import Button from './common/Button.svelte'
  import Pagination from './common/Pagination.svelte'
  import SeverityBadge from './common/SeverityBadge.svelte'

  interface Props {
    invariantId?: string
  }

  interface ProtocolEntry {
    id: string
    invariantId: string
    result: 'passed' | 'failed' | 'not-testable'
    summary: string | null
    testedAt: string
    createdBy: string
    createdByDisplay?: string
    labels: Record<string, string>
    attachments?: Array<{
      url: string
      type: 'image' | 'video' | 'log' | 'other'
      name?: string
      sizeBytes?: number
    }>
  }

  interface ProtocolResponse {
    data: ProtocolEntry[]
    meta: {
      total: number
      limit: number
      offset: number
      page: number
      totalPages: number
    }
  }

  const { invariantId }: Props = $props()

  // State
  let entries = $state<ProtocolEntry[]>([])
  let invariants = $state<Record<string, Invariant>>({})
  let total = $state(0)
  let page = $state(1)
  let limit = $state(25)
  let totalPages = $state(1)
  let loading = $state(true)
  let error = $state('')

  // Filters
  let filterResult = $state<'all' | 'passed' | 'failed' | 'not-testable'>('all')
  let filterTimeframe = $state<'all' | '24h' | '7d' | '30d'>('all')
  let filterSeverity = $state<'all' | 'critical' | 'high' | 'medium' | 'low'>('all')
  let filterActor = $state('all')
  let filterLabelKey = $state('')
  let filterLabelValue = $state('')

  let availableActors = $state<{ id: string; name: string }[]>([])
  let availableLabelKeys = $state<string[]>([])
  let availableLabelValues = $state<string[]>([])



  async function loadFilterMetadata() {
    try {
      const params = new URLSearchParams({ limit: '200' })
      if (invariantId) {
        params.set('invariantId', invariantId)
      }
      const res = await api<ProtocolResponse>(`/api/v1/protocol?${params}`)

      const missingIds = [...new Set(res.data.map(e => e.invariantId))].filter(id => !invariants[id])
      if (missingIds.length > 0) {
        const invRes = await api<{ data: Invariant[] }>('/api/v1/invariants?limit=200')
        const newInvMap = { ...invariants }
        invRes.data.forEach(inv => {
          newInvMap[inv.id] = inv
        })
        invariants = newInvMap
      }

      const actorsMap = new Map<string, string>()
      const labelKeys = new Set<string>()
      res.data.forEach(entry => {
        actorsMap.set(entry.createdBy, entry.createdByDisplay || entry.createdBy)
        if (entry.labels) {
          Object.keys(entry.labels).forEach(k => labelKeys.add(k))
        }
      })
      availableActors = Array.from(actorsMap.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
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

      if (filterActor !== 'all') {
        params.set('createdBy', filterActor)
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

      // Resolve missing invariant titles
      const missingIds = [...new Set(res.data.map(e => e.invariantId))].filter(id => !invariants[id])
      if (missingIds.length > 0) {
        // Fetch invariants
        const invRes = await api<{ data: Invariant[] }>('/api/v1/invariants?limit=200')
        const newInvMap = { ...invariants }
        invRes.data.forEach(inv => {
          newInvMap[inv.id] = inv
        })
        invariants = newInvMap
      }
    } catch (e: any) {
      error = e.message || 'Failed to load protocol entries.'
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

  function handleFilterActor(actor: string) {
    filterActor = actor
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
    if (!availableLabelValues.includes(val)) {
      availableLabelValues = [...availableLabelValues, val].sort()
    }
    filterLabelValue = val
    page = 1
  }



  function clearAllFilters() {
    filterResult = 'all'
    filterTimeframe = 'all'
    filterSeverity = 'all'
    filterActor = 'all'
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
    filterActor;
    // eslint-disable-next-line no-unused-expressions
    filterLabelKey;
    // eslint-disable-next-line no-unused-expressions
    filterLabelValue;
    // eslint-disable-next-line no-unused-expressions
    invariantId;

    loadData()
  })





  function truncate(str: string, len: number): string {
    if (str.length <= len) return str
    return str.slice(0, len) + '...'
  }

  function resultIcon(r: string): string {
    if (r === 'passed') return '✓'
    if (r === 'failed') return '✗'
    return '△'
  }

  // severity label formatting is now handled inside SeverityBadge.svelte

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
      id="filter-actor"
      bind:value={filterActor}
      emptyValue="all"
      options={availableActors.map(a => ({ value: a.id, label: a.name }))}
      ariaLabel="Filter by actor"
      placeholder="Performed by"
      onchange={() => handleFilterActor(filterActor)}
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
  {#if invariantId && invariants[invariantId]}
    <div class="invariant-filter-indicator alert-info">
      <span>Showing checks only for invariant: <strong>{invariants[invariantId].title}</strong> ({invariantId})</span>
      <button onclick={() => navigate('/protocol')} class="close-indicator" title="Show all invariants">Show all invariants</button>
    </div>
  {/if}

  {#if error}
    <div class="alert error" role="alert" aria-live="polite">{error}</div>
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
        <tbody>
          {#each Array(5) as _}
            <tr class="skeleton-row">
              <td class="col-result">
                <div class="skeleton-result-wrapper">
                  <div class="skeleton-bar skeleton-circle"></div>
                  <div class="skeleton-bar skeleton-text-short"></div>
                </div>
              </td>
              <td class="col-severity">
                <div class="skeleton-bar skeleton-badge"></div>
              </td>
              <td class="col-invariant">
                <div class="skeleton-bar skeleton-text"></div>
                <div class="skeleton-bar skeleton-text-desc"></div>
              </td>
              <td class="col-actor">
                <div class="skeleton-bar skeleton-text-short"></div>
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
  {:else if entries.length === 0}
    <p class="empty-state">No verification checks found matching the selected filters.</p>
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
            {@const lbl = visibleLabels(entry.labels, filterLabelKey, filterLabelValue)}
            <tr
              role="link"
              tabindex="0"
              class="interactive"
              onclick={() => navigate(`/protocol/run/${entry.id}`)}
              onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/protocol/run/${entry.id}`); } }}
            >
              <td class="col-result">
                <span class="run-link-cell-text" style="display: inline-flex; align-items: center; gap: var(--space-2);">
                  <span class="result result-{entry.result}" role="img" aria-label="Status: {entry.result}">{resultIcon(entry.result)}</span>
                  <span class="muted">{formatRelativeTime(entry.testedAt)}</span>
                </span>
              </td>
              <td class="col-severity">
                {#if invariants[entry.invariantId]}
                  <SeverityBadge severity={invariants[entry.invariantId].severity} />
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
              <td class="col-invariant">
                <div class="inv-title">
                  {invariants[entry.invariantId]?.title || entry.invariantId}
                </div>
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
                <div class="labels-list">
                  {#each lbl.shown as [k, v]}
                    <button
                      class="label-badge"
                      class:active={filterLabelKey === k && filterLabelValue === v}
                      onclick={(e) => { e.stopPropagation(); applyLabelFilter(k, v) }}
                      title="Filter by label {k}:{v}"
                    >
                      {k}:{truncate(v, 15)}
                    </button>
                  {/each}
                  {#if lbl.hidden.length > 0}
                    <span class="label-more" title={describeHidden(lbl.hidden)} aria-label="{lbl.hidden.length} more labels: {describeHidden(lbl.hidden)}">+{lbl.hidden.length}</span>
                  {/if}
                </div>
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
     the side columns keep their width, the invariant column takes the rest and truncates. */
  table {
    table-layout: fixed;
  }

  .col-result {
    width: 130px;
    white-space: nowrap;
  }

  .col-severity {
    white-space: nowrap;
    width: 96px;
  }

  .col-invariant {
    width: auto;
  }

  .col-actor {
    width: 140px;
    overflow-wrap: anywhere;
  }

  .col-labels {
    width: 190px;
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
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .inv-id {
    font-size: var(--font-size-xs);
    margin-top: 2px;
  }

  .actor {
    font-weight: 500;
  }

  .labels-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-width: 100%;
  }

  .label-badge {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
    /* Tappable filter control — enlarge hit area without exploding row height. */
    padding: 6px 10px;
    border-radius: 3px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    transition: all 120ms ease;
  }
  .label-badge:hover {
    border-color: var(--color-primary);
    color: var(--color-primary-text);
  }
  .label-badge.active {
    background: color-mix(in srgb, var(--color-primary) 15%, transparent);
    color: var(--color-primary-text);
    border-color: color-mix(in srgb, var(--color-primary) 30%, transparent);
  }
  .detail-badge {
    cursor: default;
  }

  /* "+N" summary of labels beyond the first three (REQ-UI-072): informative, not a filter. */
  .label-more {
    display: inline-flex;
    align-items: center;
    padding: 6px 8px;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-border);
    border-radius: 3px;
    cursor: help;
  }






  /* Skeleton Loading Styles */
  .skeleton-row td {
    padding: var(--space-3);
    vertical-align: top;
  }
  .skeleton-bar {
    background: linear-gradient(90deg, var(--color-surface) 25%, var(--color-surface-raised) 50%, var(--color-surface) 75%);
    background-size: 200% 100%;
    animation: loading-skeleton 1.5s infinite linear;
    border-radius: var(--radius-sm, 3px);
  }
  .skeleton-result-wrapper {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .skeleton-circle {
    width: 20px;
    height: 20px;
    border-radius: 50%;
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
