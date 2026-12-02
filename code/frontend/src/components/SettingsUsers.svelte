<script lang="ts">
  import {
    fetchUsers,
    createInvite,
    lockUser,
    unlockUser,
    deleteUser,
    resetUserPassword,
    revokeUserSessions,
    type User,
  } from '../lib/admin'
  import { getCurrentUser, logout } from '../lib/auth.svelte'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import ConfirmModal from './common/ConfirmModal.svelte'
  import CopyTextModal from './common/CopyTextModal.svelte'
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
  let loadingAction = $state<string | null>(null)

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
    btnSignOutEverywhere: 'Sign out everywhere',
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
    if (loadingAction) return
    error = ''
    linkModal = null
    loadingAction = 'invite'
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
      loadingAction = null
    }
  }

  async function handleToggleLock(user: User) {
    if (loadingAction) return
    error = ''
    loadingAction = `${user.id}:lock`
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
      loadingAction = null
    }
  }

  function requestDelete(user: User) {
    confirmMessage = `Delete user "${user.email}" permanently? Protocol entries will be anonymized. This cannot be undone.`
    confirmAction = async () => {
      loadingAction = `${user.id}:delete`
      try {
        await deleteUser(user.id)
        showSuccess('User deleted')
        await loadUsers()
      } catch (e: any) {
        error = e.message || 'Failed to delete user'
      } finally {
        loadingAction = null
      }
    }
  }



  // REQ-UI-074 (PR-130): ends all sessions of the user; on the own account that includes this one,
  // so the UI goes straight to the login screen instead of failing on the next request.
  function requestSignOutEverywhere(user: User) {
    confirmMessage = `Sign out "${user.email}" on all devices? Every session of this user ends now.`
    confirmAction = async () => {
      loadingAction = `${user.id}:sessions`
      try {
        await revokeUserSessions(user.id)
        if (user.id === getCurrentUser()?.id) {
          await logout()
          return
        }
        showSuccess('User signed out everywhere')
      } catch (e: any) {
        error = e.message || 'Failed to sign out user'
      } finally {
        loadingAction = null
      }
    }
  }

  async function handleReset(user: User) {
    if (loadingAction) return
    error = ''
    linkModal = null
    loadingAction = `${user.id}:reset`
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
      loadingAction = null
    }
  }

  async function confirmYes() {
    const action = confirmAction
    confirmAction = null
    confirmMessage = ''
    if (action) {
      await action()
    }
  }

  function confirmNo() {
    confirmAction = null
    confirmMessage = ''
  }



  $effect(() => {
    loadUsers()
  })
</script>

<section>
  <h2>Users</h2>
  <div class="header-info">
    <p class="hint">Invite users, lock or unlock accounts, reset passwords, and delete users.</p>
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
    loading={loadingAction?.endsWith(':delete')}
    onconfirm={confirmYes}
    oncancel={confirmNo}
  />

  <CopyTextModal
    isOpen={!!linkModal}
    title={linkModal?.title ?? ''}
    warningText={linkModal?.hint ?? ''}
    value={linkModal?.url || ''}
    onclose={() => (linkModal = null)}
  />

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
          disabled={!!loadingAction}
        />
        <Button type="submit" variant="primary" loading={loadingAction === 'invite'} disabled={!!loadingAction}>{t.btnInvite}</Button>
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
          <th scope="col">Email</th>
          <th scope="col">Status</th>
          <th scope="col">Created</th>
          <th scope="col">Last login</th>
          <th scope="col">Actions</th>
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
              <div class="row-actions">
                <Button
                  size="small"
                  variant="secondary"
                  onclick={() => handleToggleLock(user)}
                  loading={loadingAction === `${user.id}:lock`}
                  disabled={user.isInitialAdmin || !!loadingAction}
                  title={user.isInitialAdmin ? t.adminLockTooltip : undefined}
                >
                  {user.status === 'locked' ? t.btnUnlock : t.btnLock}
                </Button>
                <Button
                  size="small"
                  variant="danger"
                  onclick={() => requestDelete(user)}
                  loading={loadingAction === `${user.id}:delete`}
                  disabled={user.isInitialAdmin || !!loadingAction}
                  title={user.isInitialAdmin ? t.adminDeleteTooltip : undefined}
                >
                  {t.btnDelete}
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onclick={() => handleReset(user)}
                  loading={loadingAction === `${user.id}:reset`}
                  disabled={!!loadingAction}
                >
                  {t.btnReset}
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onclick={() => requestSignOutEverywhere(user)}
                  loading={loadingAction === `${user.id}:sessions`}
                  disabled={!!loadingAction}
                >
                  {t.btnSignOutEverywhere}
                </Button>
              </div>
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



  /* Table styles are global */
  /* The cell stays a table cell (display: flex on a <td> detaches it from the row height, PR-130);
     the flex layout lives in an inner div. Cells don't wrap — the table scrolls in .table-wrapper. */
  td {
    white-space: nowrap;
  }
  .row-actions {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }


</style>
