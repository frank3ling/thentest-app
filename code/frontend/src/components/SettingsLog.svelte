<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../lib/api'
  import FilterBar from './common/FilterBar.svelte'
  import FilterSelect from './common/FilterSelect.svelte'
  import Button from './common/Button.svelte'
  import { formatDateTime } from '../lib/date'

  type LogEntry = {
    id: string
    action: string
    actorId: string
    actorEmail: string
    targetId: string | null
    targetLabel: string | null
    meta: any
    createdAt: string
  }

  interface LogResponse {
    data: LogEntry[]
    meta: {
      total: number
      limit: number
      offset: number
      page: number
      totalPages: number
    }
  }

  let entries = $state<LogEntry[]>([])
  let total = $state(0)
  let page = $state(1)
  let limit = $state(50)
  let totalPages = $state(1)

  let filterAction = $state('')
  let filterActorEmail = $state('')

  let error = $state('')
  let loading = $state(true)

  const actionLabels: Record<string, string> = {
    'user.deleted': 'User deleted',
    'user.locked': 'User locked',
    'user.unlocked': 'User unlocked',
    'user.invited': 'Invite created',
    'user.password-changed': 'Password changed',
    'user.password-reset-requested': 'Password reset requested',
    'user.password-reset-redeemed': 'Password reset redeemed',
    'token.created': 'System token created',
    'token.revoked': 'System token revoked',
    'invariant.created': 'Invariant created',
    'invariant.updated': 'Invariant updated',
    'invariant.status-changed': 'Status changed',
  }

  function formatAction(action: string): string {
    return actionLabels[action] || action
  }



  async function loadLog() {
    error = ''
    loading = true
    try {
      const offset = (page - 1) * limit
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      if (filterAction) params.set('action', filterAction)
      if (filterActorEmail) params.set('actorEmail', filterActorEmail)

      const res = await api<LogResponse>(`/api/v1/admin/system-log?${params}`)
      entries = res.data
      total = res.meta.total
      totalPages = res.meta.totalPages
    } catch (e: any) {
      error = e.message || 'Failed to load audit logs.'
    } finally {
      loading = false
    }
  }

  function handlePrev() {
    if (page > 1) {
      page -= 1
    }
  }

  function handleNext() {
    if (page < totalPages) {
      page += 1
    }
  }

  function handleFilter() {
    page = 1
  }

  function handleReset() {
    filterAction = ''
    filterActorEmail = ''
    page = 1
  }

  let availableActors = $state<string[]>([])

  async function loadFilterMetadata() {
    try {
      const res = await api<LogResponse>('/api/v1/admin/system-log?limit=200')
      const emails = new Set<string>()
      res.data.forEach(entry => {
        if (entry.actorEmail) emails.add(entry.actorEmail)
      })
      availableActors = [...emails].sort()
    } catch { /* ignore */ }
  }

  onMount(() => {
    loadFilterMetadata()
  })

  $effect(() => {
    loadLog()
  })
</script>

<section>
  <h2>Audit log</h2>
  <div class="header-info">
    <p class="hint">Security-relevant actions for GDPR compliance. Timestamps are absolute.</p>
  </div>

  <!-- Filters Row -->
  <FilterBar>
    <FilterSelect
      id="filter-action"
      bind:value={filterAction}
      options={Object.entries(actionLabels).map(([val, label]) => ({ value: val, label }))}
      ariaLabel="Filter by action"
      placeholder="Action"
      onchange={handleFilter}
    />

    <FilterSelect
      id="filter-actor"
      bind:value={filterActorEmail}
      options={availableActors.map(actor => ({ value: actor, label: actor }))}
      ariaLabel="Filter by actor"
      placeholder="Performed by"
      onchange={handleFilter}
    />

    <Button size="small" variant="secondary" onclick={handleReset}>Reset</Button>
  </FilterBar>

  {#if error}
    <div class="alert error" role="alert" aria-live="polite">{error}</div>
  {/if}

  {#if loading}
    <p class="muted">Loading...</p>
  {:else if entries.length === 0}
    <p class="muted">No log entries.</p>
  {:else}
    <div class="table-wrapper">
      <table aria-label="Audit log">
        <thead>
          <tr>
            <th scope="col">Timestamp</th>
            <th scope="col">Action</th>
            <th scope="col">Affected Target</th>
            <th scope="col">Performed by</th>
          </tr>
        </thead>
        <tbody>
          {#each entries as entry}
            <tr>
              <td class="mono">{formatDateTime(entry.createdAt)}</td>
              <td>
                <span class="action-tag {entry.action.replace('.', '-')}">
                  {formatAction(entry.action)}
                </span>
                {#if entry.action === 'invariant.status-changed' && entry.meta}
                  <div class="meta-subtext">{entry.meta.oldStatus} &rarr; {entry.meta.newStatus}</div>
                {:else if entry.action === 'invariant.updated' && entry.meta?.fieldsChanged}
                  <div class="meta-subtext">Fields: {entry.meta.fieldsChanged.join(', ')}</div>
                {:else if entry.action === 'token.created' && entry.meta?.expiresIn}
                  <div class="meta-subtext">Expires in {entry.meta.expiresIn}d</div>
                {/if}
              </td>
              <td><span class="target-label-text">{entry.targetLabel || '—'}</span></td>
              <td>{entry.actorEmail}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="pagination-controls">
      <div class="limit-selector">
        <label for="log-limit-select">Show:</label>
        <select id="log-limit-select" value={limit} onchange={(e) => { limit = Number(e.currentTarget.value); page = 1; loadLog() }}>
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
      </div>
      {#if totalPages > 1}
        <div class="pagination">
          <Button variant="secondary" onclick={handlePrev} disabled={page === 1}>Previous</Button>
          <span class="page-info">Page {page} of {totalPages} ({total} entries)</span>
          <Button variant="secondary" onclick={handleNext} disabled={page === totalPages}>Next</Button>

          <div class="page-jump">
            <label for="log-jump-page">Go to:</label>
            <input 
              id="log-jump-page"
              type="number"
              min={1}
              max={totalPages}
              value={page}
              onchange={(e) => {
                const val = Number(e.currentTarget.value);
                if (val >= 1 && val <= totalPages) {
                  page = val;
                }
              }}
            />
          </div>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  h2 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .header-info {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-4);
    margin-bottom: var(--space-6);
  }

  .hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin: 0;
  }

  .muted {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
  }

  .alert {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius);
    font-size: var(--font-size-sm);
    margin-bottom: var(--space-4);
  }
  .alert.error {
    background: rgba(248, 113, 113, 0.15);
    border: 1px solid rgba(248, 113, 113, 0.25);
    color: var(--color-error);
  }

  /* Table styles are global */
  .mono {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    white-space: nowrap;
  }

  /* Action Tag styling */
  .action-tag {
    display: inline-flex;
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
  }
  
  .action-tag.user-deleted,
  .action-tag.token-revoked {
    background: rgba(239, 68, 68, 0.15);
    color: #f87171;
  }
  .action-tag.user-locked {
    background: rgba(245, 158, 11, 0.15);
    color: #fbbf24;
  }
  .action-tag.user-unlocked,
  .action-tag.user-invited,
  .action-tag.token-created {
    background: rgba(16, 185, 129, 0.15);
    color: #34d399;
  }
  .action-tag.invariant-created,
  .action-tag.invariant-updated,
  .action-tag.invariant-status-changed {
    background: rgba(59, 130, 246, 0.15);
    color: #60a5fa;
  }

  .target-label-text {
    font-weight: 500;
  }

  .meta-subtext {
    font-size: 11px;
    color: var(--color-text-muted);
    margin-top: 4px;
    font-family: var(--font-sans);
  }

  /* Pagination styles */
  .pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-4);
    margin-top: var(--space-6);
  }

  .pagination :global(.btn) {
    min-height: 44px;
    min-width: 44px;
    padding: 10px 20px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .page-info {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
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
</style>
