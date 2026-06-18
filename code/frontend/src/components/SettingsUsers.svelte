<script lang="ts">
  import {
    fetchUsers,
    createInvite,
    lockUser,
    unlockUser,
    deleteUser,
    resetUserPassword,
    type User,
  } from '../lib/admin.svelte'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import Modal from './common/Modal.svelte'
  import StatusBadge from './common/StatusBadge.svelte'
  import InlineBanner from './common/InlineBanner.svelte'
  import { formatDate } from '../lib/date'

  let users = $state<User[]>([])
  let error = $state('')
  let successMsg = $state('')

  let inviteEmail = $state('')
  let linkModal = $state<{ title: string; hint: string; url: string } | null>(null)

  let confirmAction = $state<(() => Promise<void>) | null>(null)
  let confirmMessage = $state('')
  let loading = $state(false)

  const t = {
    confirmTitle: 'Confirm action',
    confirmCancel: 'Cancel',
    confirmYes: 'Confirm',
    inviteTitle: 'Invite link',
    inviteHint: (email: string) => `Send this link to ${email}. It expires in 48 hours.`,
    resetTitle: 'Password reset link',
    resetHint: (email: string) => `Send this link to ${email}. It expires in 15 minutes.`,
    inviteFormTitle: 'Invite new user',
    placeholderEmail: 'Email address',
    btnInvite: 'Invite user',
    ariaInviteEmail: 'Email for invite',
    userDirectoryTitle: 'User Directory',
    btnCopy: 'Copy',
    btnLock: 'Lock',
    btnUnlock: 'Unlock',
    btnDelete: 'Delete',
    btnReset: 'Reset PW',
    badgeLocked: 'Locked',
    badgeActive: 'Active',
    adminLockTooltip: 'Initial admin cannot be locked',
    adminDeleteTooltip: 'Initial admin cannot be deleted',
  }

  async function loadUsers() {
    error = ''
    try {
      users = await fetchUsers()
    } catch (e: any) {
      error = e.message || 'Failed to load users'
    }
  }

  function showSuccess(msg: string) {
    successMsg = msg
    setTimeout(() => (successMsg = ''), 4000)
  }

  async function handleInvite() {
    if (loading) return
    error = ''
    linkModal = null
    loading = true
    try {
      const result = await createInvite(inviteEmail)
      linkModal = {
        title: t.inviteTitle,
        hint: t.inviteHint(inviteEmail),
        url: window.location.origin + '/invite/' + result.token,
      }
      inviteEmail = ''
      await loadUsers()
    } catch (e: any) {
      error = e.message || 'Failed to create invite'
    } finally {
      loading = false
    }
  }

  async function handleToggleLock(user: User) {
    if (loading) return
    error = ''
    loading = true
    try {
      if (user.status === 'locked') {
        await unlockUser(user.id)
      } else {
        await lockUser(user.id)
      }
      await loadUsers()
    } catch (e: any) {
      error = e.message || 'Failed to update user'
    } finally {
      loading = false
    }
  }

  function requestDelete(user: User) {
    confirmMessage = `Delete user "${user.email}" permanently? Protocol entries will be anonymized. This cannot be undone.`
    confirmAction = async () => {
      try {
        await deleteUser(user.id)
        showSuccess('User deleted')
        await loadUsers()
      } catch (e: any) {
        error = e.message || 'Failed to delete user'
      }
    }
  }



  async function handleReset(user: User) {
    if (loading) return
    error = ''
    linkModal = null
    loading = true
    try {
      const result = await resetUserPassword(user.id)
      linkModal = {
        title: t.resetTitle,
        hint: t.resetHint(user.email),
        url: window.location.origin + '/reset/' + result.token,
      }
    } catch (e: any) {
      error = e.message || 'Failed to generate reset link'
    } finally {
      loading = false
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
    linkModal = null
  }

  $effect(() => {
    loadUsers()
  })
</script>

<section>
  <h2>Users</h2>
  <div class="header-info">
    <p class="hint">Invite, lock, unlock, and manage user roles and permissions.</p>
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

  <Modal isOpen={!!linkModal} title={linkModal?.title ?? ''} onclose={() => (linkModal = null)}>
    {#if linkModal}
      <p id="invite-link-hint" class="hint" style="margin-bottom: var(--space-4);">{linkModal.hint}</p>
      <div class="link-row">
        <input type="text" id="invite-link-input" readonly value={linkModal.url} aria-label={linkModal.title} aria-describedby="invite-link-hint" style="width: 100%;" />
        <button class="primary" onclick={() => copyToClipboard(linkModal!.url)} disabled={loading}>{t.btnCopy}</button>
      </div>
    {/if}
  </Modal>

  <div class="form-panel-wrapper">
    <Panel padding="var(--space-6)">
      {#snippet header()}
        <h3 style="margin: 0;">{t.inviteFormTitle}</h3>
      {/snippet}
      <form class="inline-form" onsubmit={(e) => { e.preventDefault(); handleInvite() }}>
        <input
          type="email"
          placeholder={t.placeholderEmail}
          bind:value={inviteEmail}
          required
          aria-label={t.ariaInviteEmail}
          disabled={loading}
        />
        <Button type="submit" variant="primary" loading={loading} disabled={loading}>{t.btnInvite}</Button>
      </form>
    </Panel>
  </div>

  <div class="table-header">
    <h3>{t.userDirectoryTitle}</h3>
  </div>

  <div class="table-wrapper">
    <table aria-label="User list">
      <thead>
        <tr>
          <th>Email</th>
          <th>Status</th>
          <th>Created</th>
          <th>Last login</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {#each users as user}
          <tr>
            <td>{user.email}</td>
            <td>
              <StatusBadge
                status={user.status === 'locked' ? 'inactive' : 'active'}
                label={user.status === 'locked' ? t.badgeLocked : t.badgeActive}
              />
            </td>
            <td>{formatDate(user.createdAt)}</td>
            <td>{user.lastLoginAt ? formatDate(user.lastLoginAt) : '—'}</td>
            <td class="actions">
              <Button
                size="small"
                variant="secondary"
                onclick={() => handleToggleLock(user)}
                disabled={user.isInitialAdmin || loading}
                title={user.isInitialAdmin ? t.adminLockTooltip : undefined}
              >
                {user.status === 'locked' ? t.btnUnlock : t.btnLock}
              </Button>
              <Button
                size="small"
                variant="danger"
                onclick={() => requestDelete(user)}
                disabled={user.isInitialAdmin || loading}
                title={user.isInitialAdmin ? t.adminDeleteTooltip : undefined}
              >
                {t.btnDelete}
              </Button>
              <Button
                size="small"
                variant="secondary"
                onclick={() => handleReset(user)}
                disabled={loading}
              >
                {t.btnReset}
              </Button>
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
    margin-bottom: var(--space-2);
  }

  .inline-form {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
    margin-top: var(--space-4);
  }
  .inline-form input {
    flex: 1;
    min-width: 180px;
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


  /* Table styles are global */
  .actions {
    display: flex;
    gap: var(--space-2);
    flex-wrap: nowrap;
    align-items: center;
  }


</style>
