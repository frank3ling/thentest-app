<script lang="ts">
  import { tick } from 'svelte'
  import {
    fetchTokens,
    createToken,
    revokeToken,
    rotateToken,
    type SystemToken,
  } from '../lib/admin'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import ConfirmModal from './common/ConfirmModal.svelte'
  import CopyTextModal from './common/CopyTextModal.svelte'
  import Modal from './common/Modal.svelte'
  import TokenConnectHelp from './TokenConnectHelp.svelte'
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
    btnCreate: 'Create API key',
    modalTitle: 'API key created',
    modalWarning: 'This API key is shown only once. Copy it now.',
    btnCopy: 'Copy',
    activeKeysTitle: 'Active API keys',
    showInactive: 'Show inactive keys',
    revokeKey: 'Revoke',
    rotateKey: 'Rotate',
    // Accessible names start with the visible word (WCAG 2.5.3) and name the key of the row.
    revokeKeyLabel: (name: string) => `Revoke API key ${name}`,
    rotateKeyLabel: (name: string) => `Rotate API key ${name}`,
    revokedLabel: 'Revoked',
    rotateModalTitle: 'System token rotated',
    rotateModalWarning: 'This is the new token value, shown only once. Copy it now — the old value keeps working until',
    copied: 'Copied to clipboard',
    copyFailed: 'Copy failed — select the text and copy it manually.',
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
  let tokenModal = $state<{ token: string; kind: 'created' | 'rotated'; previousExpiresAt?: string } | null>(null)

  let confirmAction = $state<(() => Promise<void>) | null>(null)
  let confirmMessage = $state('')
  let rotatingId = $state<string | null>(null)
  let lastRotatedId: string | null = null
  let tokenNameInput = $state<HTMLInputElement | null>(null)
  let copyStatus = $state('')

  // REQ-A11Y-014: copying is announced in the dialog's status region, a failure too.
  async function copyText(text: string) {
    copyStatus = ''
    try {
      await navigator.clipboard.writeText(text)
      copyStatus = t.copied
    } catch {
      copyStatus = t.copyFailed
    }
  }

  // The Rotate button is disabled while the request runs, so the dialog can't remember it as
  // the element to return to — put focus back on it explicitly (REQ-A11Y-009).
  async function closeRotateModal() {
    tokenModal = null
    await tick()
    if (lastRotatedId) {
      document.querySelector<HTMLElement>(`[data-rotate="${CSS.escape(lastRotatedId)}"]`)?.focus()
    }
  }

  // PR-104: a token still in its grace period shows a short-lived reminder that the old
  // secret is about to stop working, since that's the moment someone might need to act.
  function graceHint(token: SystemToken): string | null {
    if (!token.previousExpiresAt) return null
    if (new Date(token.previousExpiresAt) < new Date()) return null
    return `Previous key valid until ${formatDate(token.previousExpiresAt)}`
  }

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
      tokenModal = { token: result.token, kind: 'created' }
      tokenName = ''
      tokenExpires = ''
      await loadTokens()
    } catch (e: any) {
      error = e.message || 'Failed to create token'
    } finally {
      loading = false
    }
  }

  async function handleRotate(token: SystemToken) {
    if (rotatingId) return
    error = ''
    rotatingId = token.id
    lastRotatedId = token.id
    try {
      const result = await rotateToken(token.id)
      tokenModal = { token: result.token, kind: 'rotated', previousExpiresAt: result.previousExpiresAt }
      await loadTokens()
    } catch (e: any) {
      error = e.message || 'Failed to rotate token'
    } finally {
      rotatingId = null
    }
  }

  function requestRevoke(token: SystemToken) {
    confirmMessage = `Revoke API key "${token.name}"? API calls using this key will immediately fail.`
    confirmAction = async () => {
      try {
        await revokeToken(token.id)
        showSuccess('API key revoked')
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

  <ConfirmModal
    isOpen={!!confirmAction}
    title={t.confirmTitle}
    message={confirmMessage}
    {loading}
    onconfirm={confirmYes}
    oncancel={confirmNo}
  />

  <div class="form-panel-wrapper">
    <Panel padding="var(--space-6)">
      {#snippet header()}
        <h3 style="margin: 0;">{t.createKeyTitle}</h3>
      {/snippet}
      <form class="inline-form" onsubmit={(e) => { e.preventDefault(); handleCreateToken() }}>
        <input
          bind:this={tokenNameInput}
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

  <!-- Rotate: new value once, no connection help (REQ-UI-075, REQ-UI-076). -->
  <CopyTextModal
    isOpen={tokenModal?.kind === 'rotated'}
    title={t.rotateModalTitle}
    warningText={`${t.rotateModalWarning} ${tokenModal?.previousExpiresAt ? formatDate(tokenModal.previousExpiresAt) : ''}.`}
    value={tokenModal?.token || ''}
    onclose={closeRotateModal}
  />

  <!-- Create: value once plus connection help (REQ-UI-059, REQ-UI-076). Copying does not close the
       dialog here, so the connection blocks stay reachable after copying the key. -->
  <Modal
    isOpen={tokenModal?.kind === 'created'}
    title={t.modalTitle}
    onclose={() => { tokenModal = null; copyStatus = '' }}
    returnFocusTo={tokenNameInput}
  >
    {#if tokenModal?.kind === 'created'}
      <p id="token-created-hint" class="warning-text">{t.modalWarning}</p>
      <div class="key-row">
        <input
          type="text"
          readonly
          value={tokenModal.token}
          aria-label="API key"
          aria-describedby="token-created-hint"
        />
        <Button variant="primary" onclick={() => copyText(tokenModal?.token ?? '')}>{t.btnCopy}</Button>
      </div>
      <TokenConnectHelp token={tokenModal.token} origin={window.location.origin} copy={copyText} />
      <p class="copy-status" role="status">{copyStatus}</p>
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
            <td>
              {token.name}
              {#if !token.revokedAt && graceHint(token)}
                <div class="grace-hint">{graceHint(token)}</div>
              {/if}
            </td>
            <td><code>...{token.tokenSuffix}</code></td>
            <td>{formatDate(token.createdAt)}</td>
            <td>{token.expiresAt ? formatDate(token.expiresAt) : 'Never'}</td>
            <td class="actions">
              <div class="row-actions">
                {#if !token.revokedAt}
                  <Button size="small" variant="secondary" loading={rotatingId === token.id} disabled={loading || !!rotatingId} onclick={() => handleRotate(token)} data-rotate={token.id} aria-label={t.rotateKeyLabel(token.name)}>{t.rotateKey}</Button>
                  <Button size="small" variant="danger" loading={loading} disabled={loading || !!rotatingId} onclick={() => requestRevoke(token)} aria-label={t.revokeKeyLabel(token.name)}>{t.revokeKey}</Button>
                {:else}
                  <StatusBadge status="archived" label={t.revokedLabel} />
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

<style>
  .warning-text {
    margin: 0 0 var(--space-4) 0;
    color: var(--color-warning);
    font-size: var(--font-size-sm);
    line-height: 1.5;
  }
  .key-row {
    display: flex;
    gap: var(--space-2);
    width: 100%;
  }
  .copy-status {
    min-height: 1.5em;
    margin: var(--space-2) 0 0;
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
  }
  .key-row input {
    flex: 1;
    min-width: 0;
  }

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
    border: 1px solid var(--color-border-control);
    border-radius: var(--radius);
    background: var(--color-surface-raised);
    color: var(--color-text);
    font-size: var(--font-size-sm);
  }


  /* Table styles are global */
  /* The cell stays a table cell (display: flex on a <td> detaches it from the row height, PR-130);
     the flex layout lives in an inner div. Cells don't wrap — the table scrolls in .table-wrapper. */
  td {
    white-space: nowrap;
  }
  .row-actions {
    display: flex;
    gap: var(--space-1);
    align-items: center;
  }

  .grace-hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    margin-top: 2px;
  }

  .revoked td {
    opacity: 0.5;
  }
  .revoked td:not(.actions) {
    text-decoration: line-through;
  }
</style>
