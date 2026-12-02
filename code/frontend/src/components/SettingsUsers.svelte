<script lang="ts">
  import { tick } from 'svelte'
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
    moreActions: (email: string) => `More actions for ${email}`,
    badgeLocked: 'Locked',
    badgeActive: 'Active',
    adminLockTooltip: 'Initial admin cannot be locked',
    adminResetTooltip: 'Initial admin cannot be reset',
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
      // The row may be gone; fall back to the table heading so focus doesn't drop to <body>.
      await tick()
      if (users.some((u) => u.id === user.id)) focusRowMenuButton(user.id)
      else directoryHeading?.focus()
    }
  }



  // REQ-UI-077 (PR-130): rarely used actions live in a row menu, so a narrow window doesn't
  // scroll them out of sight. The menu is position: fixed, anchored to the "⋯" button.
  const MENU_WIDTH = 240
  let rowMenu = $state<{ user: User; top?: number; bottom?: number; left: number } | null>(null)
  let directoryHeading = $state<HTMLElement | null>(null)
  // Rough height of the menu (two items, one with a reason line) to decide up or down.
  const MENU_HEIGHT = 120
  let rowMenuEl = $state<HTMLElement | null>(null)

  // Keyboard: focus lands on the first item, arrows cycle, Tab leaves and closes (REQ-UI-077).
  $effect(() => {
    rowMenuEl?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  })

  function menuItems(): HTMLElement[] {
    return [...(rowMenuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
  }

  function toggleRowMenu(e: MouseEvent, user: User) {
    if (rowMenu?.user.id === user.id) {
      closeRowMenu()
      return
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8))
    // Open upwards when there is no room below (last row at 200 % zoom, a11y self-test).
    const openUp = rect.bottom + 4 + MENU_HEIGHT > window.innerHeight && rect.top - 4 - MENU_HEIGHT >= 0
    rowMenu = openUp
      ? { user, bottom: window.innerHeight - (rect.top - 4), left }
      : { user, top: rect.bottom + 4, left }
  }

  function focusRowMenuButton(id: string) {
    document.querySelector<HTMLElement>(`[data-row-menu="${CSS.escape(id)}"]`)?.focus()
  }

  function closeRowMenu(returnFocus = false) {
    const id = rowMenu?.user.id
    rowMenu = null
    if (returnFocus && id) focusRowMenuButton(id)
  }

  // Take the user before closing: the menu state is gone afterwards.
  function runMenuAction(action: (user: User) => unknown) {
    const user = rowMenu?.user
    // Focus "⋯" first: the dialog remembers the focused element and returns there on close,
    // the menu item itself is gone by then (REQ-A11Y-009).
    closeRowMenu(true)
    if (user) action(user)
  }

  $effect(() => {
    if (!rowMenu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRowMenu(true)
      else if (e.key === 'Tab') closeRowMenu(true)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const items = menuItems()
        const i = items.indexOf(document.activeElement as HTMLElement)
        const step = e.key === 'ArrowDown' ? 1 : -1
        items[(i + step + items.length) % items.length]?.focus()
      }
    }
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('.row-menu') && !target.closest('[data-row-menu]')) closeRowMenu()
    }
    const onMove = () => closeRowMenu()
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick, true)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  })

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
      // "⋯" was disabled while the action ran, so the dialog's focus return was lost.
      await tick()
      focusRowMenuButton(user.id)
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
    <h3 bind:this={directoryHeading} tabindex="-1">{t.userDirectoryTitle}</h3>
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
                <!-- Initial admin: aria-disabled, not disabled — stays focusable so the reason is
                     reachable by keyboard (REQ-UI-053, INV-UI-005). -->
                <Button
                  size="small"
                  variant="secondary"
                  onclick={() => { if (!user.isInitialAdmin) handleToggleLock(user) }}
                  loading={loadingAction === `${user.id}:lock`}
                  disabled={!!loadingAction}
                  aria-disabled={user.isInitialAdmin ? 'true' : undefined}
                  aria-describedby={user.isInitialAdmin ? `lock-reason-${user.id}` : undefined}
                  title={user.isInitialAdmin ? t.adminLockTooltip : undefined}
                >
                  {user.status === 'locked' ? t.btnUnlock : t.btnLock}
                </Button>
                {#if user.isInitialAdmin}
                  <span id="lock-reason-{user.id}" class="sr-only">{t.adminLockTooltip}</span>
                {/if}
                <!-- Initial admin: same pattern as Lock (REQ-UI-057, INV-UI-005, PR-133). -->
                <Button
                  size="small"
                  variant="secondary"
                  onclick={() => { if (!user.isInitialAdmin) handleReset(user) }}
                  loading={loadingAction === `${user.id}:reset`}
                  disabled={!!loadingAction}
                  aria-disabled={user.isInitialAdmin ? 'true' : undefined}
                  aria-describedby={user.isInitialAdmin ? `reset-reason-${user.id}` : undefined}
                  title={user.isInitialAdmin ? t.adminResetTooltip : undefined}
                >
                  {t.btnReset}
                </Button>
                {#if user.isInitialAdmin}
                  <span id="reset-reason-{user.id}" class="sr-only">{t.adminResetTooltip}</span>
                {/if}
                <Button
                  size="small"
                  variant="ghost"
                  onclick={(e: MouseEvent) => toggleRowMenu(e, user)}
                  loading={loadingAction === `${user.id}:delete` || loadingAction === `${user.id}:sessions`}
                  disabled={!!loadingAction}
                  aria-label={t.moreActions(user.email)}
                  aria-haspopup="menu"
                  aria-expanded={rowMenu?.user.id === user.id ? 'true' : 'false'}
                  data-row-menu={user.id}
                >
                  ⋯
                </Button>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <!-- Row menu (REQ-UI-077). Fixed position, so the scrolling .table-wrapper cannot clip it. -->
  {#if rowMenu}
    <div class="row-menu" role="menu" bind:this={rowMenuEl} aria-label={t.moreActions(rowMenu.user.email)} style:top={rowMenu.top !== undefined ? `${rowMenu.top}px` : undefined}
      style:bottom={rowMenu.bottom !== undefined ? `${rowMenu.bottom}px` : undefined}
      style:left="{rowMenu.left}px">
      <button role="menuitem" onclick={() => runMenuAction(requestSignOutEverywhere)}>{t.btnSignOutEverywhere}</button>
      <!-- Delete: last, styled as danger; for the initial admin disabled but focusable, with the
           reason visible in the item (REQ-UI-054, INV-UI-005). -->
      {#if rowMenu.user.isInitialAdmin}
        <button role="menuitem" class="danger" aria-disabled="true">
          {t.btnDelete}
          <span class="menu-reason">{t.adminDeleteTooltip}</span>
        </button>
      {:else}
        <button role="menuitem" class="danger" onclick={() => runMenuAction(requestDelete)}>{t.btnDelete}</button>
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
  .row-menu {
    position: fixed;
    z-index: 300;
    width: 240px;
    padding: var(--space-1) 0;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--color-black) 40%, transparent);
  }
  .row-menu button {
    display: block;
    width: 100%;
    padding: var(--space-2) var(--space-4);
    background: transparent;
    border: none;
    border-radius: 0;
    color: var(--color-text);
    font-size: var(--font-size-sm);
    text-align: left;
    cursor: pointer;
  }
  .row-menu button:hover,
  .row-menu button:focus-visible {
    background: var(--color-surface);
  }
  :global(.btn[aria-disabled='true']) {
    opacity: 0.5;
    cursor: not-allowed;
  }
  h3[tabindex='-1']:focus {
    outline: none;
  }

  .row-menu button.danger {
    color: var(--color-error-text);
  }
  .row-menu button[aria-disabled='true'] {
    color: var(--color-text-muted);
    cursor: not-allowed;
  }
  .menu-reason {
    display: block;
    font-size: var(--font-size-xs);
  }

  /* position: relative keeps the visually hidden lock reason inside the scrolling table
     container; without it the absolute span widened the page at 320 px (REQ-A11Y-004). */
  .row-actions {
    position: relative;
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }


</style>
