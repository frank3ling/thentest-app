<script lang="ts">
  import {
    fetchTokens,
    createToken,
    revokeToken,
    type SystemToken,
  } from '../lib/admin.svelte'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import Modal from './common/Modal.svelte'
  import StatusBadge from './common/StatusBadge.svelte'
  import InlineBanner from './common/InlineBanner.svelte'
  import { formatDate } from '../lib/date'

  let tokens = $state<SystemToken[]>([])
  let error = $state('')
  let showInactive = $state(false)
  let loading = $state(false)

  const t = {
    confirmTitle: 'Confirm action',
    confirmCancel: 'Cancel',
    confirmYes: 'Confirm',
    createKeyTitle: 'Create new API key',
    placeholderName: 'Token name',
    expiryNone: 'No expiration',
    expiry30: '30 days',
    expiry60: '60 days',
    expiry90: '90 days',
    btnCreate: 'Create token',
    modalTitle: 'System token created',
    modalWarning: 'This token is shown only once. Copy it now — you won\'t be able to see it again.',
    btnCopy: 'Copy',
    activeKeysTitle: 'Active API keys',
    showInactive: 'Show inactive keys',
    deleteKey: 'Delete',
    revokedLabel: 'Revoked',
  }

  const filteredTokens = $derived(
    tokens.filter(
      (token) =>
        showInactive ||
        (!token.revokedAt &&
          (!token.expiresAt || new Date(token.expiresAt) >= new Date()))
    )
  )
  let successMsg = $state('')

  let tokenName = $state('')
  let tokenExpires = $state('')
  let tokenModal = $state<{ token: string } | null>(null)

  let confirmAction = $state<(() => Promise<void>) | null>(null)
  let confirmMessage = $state('')

  async function loadTokens() {
    error = ''
    try {
      tokens = await fetchTokens()
    } catch (e: any) {
      error = e.message || 'Failed to load tokens'
    }
  }

  function showSuccess(msg: string) {
    successMsg = msg
    setTimeout(() => (successMsg = ''), 4000)
  }

  async function handleCreateToken() {
    if (loading) return
    error = ''
    tokenModal = null
    loading = true
    try {
      const expires = tokenExpires ? parseInt(tokenExpires, 10) : undefined
      const result = await createToken(tokenName, expires)
      tokenModal = { token: result.token }
      tokenName = ''
      tokenExpires = ''
      await loadTokens()
    } catch (e: any) {
      error = e.message || 'Failed to create token'
    } finally {
      loading = false
    }
  }

  function requestRevoke(token: SystemToken) {
    confirmMessage = `Delete token "${token.name}"? API calls using this token will immediately fail.`
    confirmAction = async () => {
      try {
        await revokeToken(token.id)
        showSuccess('Token deleted')
        await loadTokens()
      } catch (e: any) {
        error = e.message || 'Failed to revoke token'
      }
    }
  }

  async function confirmYes() {
    const action = confirmAction
    confirmAction = null
    confirmMessage = ''
    if (action) {
      loading = true
      try {
        await action()
      } finally {
        loading = false
      }
    }
  }

  function confirmNo() {
    confirmAction = null
    confirmMessage = ''
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text)
    tokenModal = null
  }

  $effect(() => {
    loadTokens()
  })
</script>

<section>
  <h2>API keys</h2>
  <div class="header-info">
    <p class="hint">Generate and revoke Bearer tokens for automated agents and verification runners.</p>
  </div>

  {#if error}
    <InlineBanner type="error" message={error} />
  {/if}
  {#if successMsg}
    <InlineBanner type="success" message={successMsg} />
  {/if}

  <Modal isOpen={!!confirmAction} title={t.confirmTitle} onclose={confirmNo}>
    <p>{confirmMessage}</p>
    {#snippet actions()}
      <button class="secondary" onclick={confirmNo} disabled={loading}>{t.confirmCancel}</button>
      <button class="danger" onclick={confirmYes} disabled={loading}>{t.confirmYes}</button>
    {#if loading}
      <span class="spinner" aria-hidden="true" style="margin-left: 8px; vertical-align: middle;"></span>
    {/if}
    {/snippet}
  </Modal>

  <div class="form-panel-wrapper">
    <Panel padding="var(--space-6)">
      {#snippet header()}
        <h3 style="margin: 0;">{t.createKeyTitle}</h3>
      {/snippet}
      <form class="inline-form" onsubmit={(e) => { e.preventDefault(); handleCreateToken() }}>
        <input
          class="token-name"
          type="text"
          placeholder={t.placeholderName}
          bind:value={tokenName}
          required
          aria-label={t.placeholderName}
          disabled={loading}
        />
        <select class="token-expires" bind:value={tokenExpires} aria-label="Token expiry" disabled={loading}>
          <option value="">{t.expiryNone}</option>
          <option value="30">{t.expiry30}</option>
          <option value="60">{t.expiry60}</option>
          <option value="90">{t.expiry90}</option>
        </select>
        <Button type="submit" variant="primary" loading={loading} disabled={loading}>{t.btnCreate}</Button>
      </form>
    </Panel>
  </div>

  <Modal isOpen={!!tokenModal} title={t.modalTitle} onclose={() => (tokenModal = null)}>
    {#if tokenModal}
      <p id="token-created-hint" class="hint warning-text" style="margin-bottom: var(--space-4);">{t.modalWarning}</p>
      <div class="link-row">
        <input type="text" id="system-token-input" readonly value={tokenModal.token} aria-label="System token" aria-describedby="token-created-hint" style="width: 100%;" />
        <button class="primary" onclick={() => copyToClipboard(tokenModal!.token)}>{t.btnCopy}</button>
      </div>
    {/if}
  </Modal>

  <div class="table-header">
    <h3>{t.activeKeysTitle}</h3>
    <label class="filter-toggle">
      <input type="checkbox" bind:checked={showInactive} disabled={loading} />
      {t.showInactive}
    </label>
  </div>

  <div class="table-wrapper">
    <table aria-label="API keys">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Suffix</th>
          <th scope="col">Created</th>
          <th scope="col">Expires</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        {#each filteredTokens as token}
          <tr class:revoked={!!token.revokedAt}>
            <td>{token.name}</td>
            <td><code>...{token.tokenSuffix}</code></td>
            <td>{formatDate(token.createdAt)}</td>
            <td>{token.expiresAt ? formatDate(token.expiresAt) : 'Never'}</td>
            <td class="actions">
              {#if !token.revokedAt}
                <Button size="small" variant="danger" loading={loading} disabled={loading} onclick={() => requestRevoke(token)}>{t.deleteKey}</Button>
              {:else}
                <StatusBadge status="archived" label={t.revokedLabel} />
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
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

  h3 {
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
    margin: 0 0 var(--space-4);
  }

  .form-panel-wrapper {
    margin-bottom: var(--space-6);
    max-width: 600px;
    width: 100%;
  }

  .table-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--space-2);
  }
  .table-header h3 {
    margin: 0;
  }
  .filter-toggle {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    cursor: pointer;
    user-select: none;
  }
  .filter-toggle input {
    margin: 0;
    width: auto;
    cursor: pointer;
  }

  .inline-form {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
    margin-top: var(--space-4);
  }
  .inline-form .token-name {
    flex: 2;
    min-width: 160px;
  }
  .inline-form .token-expires {
    flex: 0;
    min-width: 130px;
    padding: 6px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface-raised);
    color: var(--color-text);
    font-size: var(--font-size-sm);
  }

  .link-row {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .link-row input {
    flex: 1;
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    background: var(--color-bg);
  }

  .warning-text {
    color: var(--color-warning);
    font-weight: 500;
    font-size: var(--font-size-sm);
    line-height: 1.5;
    margin: 0 0 var(--space-2);
  }

  /* Table styles are global */
  .actions {
    display: flex;
    gap: var(--space-1);
    align-items: center;
  }

  .revoked td {
    opacity: 0.5;
  }
  .revoked td:not(.actions) {
    text-decoration: line-through;
  }
</style>
