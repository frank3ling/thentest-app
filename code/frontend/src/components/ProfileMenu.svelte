<script lang="ts">
  import { version } from '../../package.json'
  import { getCurrentUser, logout } from '../lib/auth.svelte'
  import { navigate } from '../lib/router.svelte'

  // Build identity shown in the menu footer (licensing.md "UI About & Support Options", PR-130),
  // taken from package.json so it cannot drift from the released version (F-FE-073).
  const APP_VERSION = `v${version}`
  // Single repo link (was two separate, both pointing at the wrong repo name —
  // "thentest" instead of "thentest-app", a 404 for real users).
  const REPO_URL = 'https://github.com/frank3ling/thentest-app'

  let open = $state(false)
  let avatarBtn = $state<HTMLButtonElement | null>(null)

  const user = $derived(getCurrentUser())

  const initials = $derived.by(() => {
    if (!user) return '??'
    const local = user.email.split('@')[0]
    const parts = local.split(/[._-]/)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase()
    }
    return local.slice(0, 2).toUpperCase()
  })

  function toggle() {
    open = !open
  }

  function close() {
    open = false
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      close()
      // Return focus to the trigger so keyboard users aren't dropped at the top
      // of the document (F-FE-047).
      avatarBtn?.focus()
    }
  }

  function handleClickOutside(e: MouseEvent) {
    const target = e.target as HTMLElement
    if (!target.closest('.dropdown-wrapper')) {
      close()
    }
  }

  $effect(() => {
    if (open) {
      document.addEventListener('click', handleClickOutside, true)
      document.addEventListener('keydown', handleKeydown)
      return () => {
        document.removeEventListener('click', handleClickOutside, true)
        document.removeEventListener('keydown', handleKeydown)
      }
    }
  })

  // REQ-UI-078 (PR-132): tabbing out of button and menu closes the menu. Only when focus lands on a
  // known element outside — a click on non-focusable menu text (relatedTarget null) keeps it open;
  // clicks outside are handled by handleClickOutside.
  function handleFocusOut(e: FocusEvent) {
    const next = e.relatedTarget as Node | null
    if (open && next && !(e.currentTarget as HTMLElement).contains(next)) close()
  }

  async function handleLogout() {
    close()
    await logout()
  }
</script>

<div class="dropdown-wrapper" onfocusout={handleFocusOut}>
  <!-- Name from content, email first (REQ-UI-079, WCAG 2.5.3 Label in Name, PR-132). -->
  <button
    class="profile-btn"
    class:open
    bind:this={avatarBtn}
    onclick={toggle}
    aria-expanded={open}
    aria-haspopup="true"
  >
    <span class="avatar" aria-hidden="true">{initials}</span>
    {#if user}
      <span class="profile-email" title={user.email}>{user.email}</span>
    {/if}
    <span class="sr-only">User menu</span>
    <svg class="chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
  </button>

  {#if open}
    <div class="dropdown">
      {#if user}
        <!-- Only on the icon rail (<1024px); above it the email sits next to the avatar (PR-130). -->
        <div class="identity narrow-only">
          <span class="email">{user.email}</span>
        </div>
      {/if}
      <div class="menu-items">
        <a href="/settings/profile" onclick={(e) => { e.preventDefault(); navigate('/settings/profile'); close() }}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          <span>Settings</span>
        </a>
        {#if import.meta.env.DEV}
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" onclick={close}>
            <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <span>OpenAPI Spec</span>
          </a>
        {/if}
        <button onclick={handleLogout}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          <span>Sign out</span>
        </button>
      </div>
      <!-- div, not <footer>: a footer here would be a second contentinfo landmark. -->
      <div class="menu-footer">
        <span>ThenTest {APP_VERSION}</span>
        <span>FSL-1.1-Apache-2.0</span>
        <a href={REPO_URL} target="_blank" rel="noreferrer" onclick={close}>GitHub</a>
      </div>
    </div>
  {/if}
</div>

<style>
  .dropdown-wrapper {
    position: relative;
  }

  /* Profile row at the bottom of the navigation (PR-112): avatar + email, menu opens upward. */
  .profile-btn {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    /* 44px touch target (WCAG 2.5.8), like the nav links. */
    min-height: 44px;
    padding: var(--space-2) var(--space-2);
    background: transparent;
    border: none;
    border-radius: var(--radius);
    color: var(--color-text-muted);
    cursor: pointer;
    text-align: left;
    transition: all 120ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .profile-btn:hover,
  .profile-btn.open {
    background: var(--color-surface-raised);
    color: var(--color-text);
  }

  .avatar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    /* 650 like the primary button: white on --color-primary is only 3.1:1, 650 gives 4.87:1
       (INV-A11Y-003, F-FE-076, see design-system.md). */
    background: var(--color-primary-650);
    color: var(--color-white);
    font-size: var(--font-size-xs);
    font-weight: 600;
    letter-spacing: 0.5px;
    user-select: none;
  }

  .profile-email {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--font-size-sm);
    font-weight: 500;
  }

  .chevron {
    flex-shrink: 0;
    color: var(--color-text-disabled);
    transition: transform 120ms ease;
  }
  .profile-btn.open .chevron {
    transform: rotate(180deg);
  }

  /* Icon rail below 1024 CSS-px: only the avatar shows; the email moves out of sight but stays in
     the DOM, the menu still opens upward (REQ-UI-044, REQ-UI-073, PR-127). */
  @media (max-width: 1023px) {
    .profile-btn {
      justify-content: center;
      padding: var(--space-2) 0;
    }
    .profile-email {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
    .chevron {
      display: none;
    }
  }

  .dropdown {
    position: absolute;
    left: 0;
    bottom: calc(100% + var(--space-2));
    min-width: 100%;
    width: max-content;
    max-width: 280px;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--color-black) 40%, transparent);
    z-index: 300;
    overflow: hidden;
      /* Fits the viewport at high zoom: the sidebar is fixed, so the page can't scroll to it. */
    max-height: calc(100vh - 72px);
    overflow-y: auto;
  }

  .identity {
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--color-border-subtle);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .email {
    overflow-wrap: anywhere;
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text);
  }

  .menu-items {
    padding: var(--space-1) 0;
  }
  .menu-items a,
  .menu-items button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    text-align: left;
    padding: var(--space-2) var(--space-4);
    background: transparent;
    border: none;
    border-radius: 0;
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    font-weight: 500;
    cursor: pointer;
    text-decoration: none;
    transition: all 120ms ease;
  }
  .menu-items a:hover,
  .menu-items button:hover {
    background: var(--color-surface);
    color: var(--color-text);
  }

  /* One item per line: a dot-separated line wrapped mid-way in the narrow menu (PR-130). */
  .menu-footer {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: var(--space-2) var(--space-4);
    border-top: 1px solid var(--color-border-subtle);
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
  }
  .menu-footer a {
    color: var(--color-primary-text);
  }

  /* The identity block only helps on the icon rail, where the email is not visible (PR-130). */
  @media (min-width: 1024px) {
    .identity.narrow-only {
      display: none;
    }
  }

  .menu-icon {
    color: var(--color-text-disabled);
    transition: color 120ms ease;
  }
  .menu-items a:hover .menu-icon,
  .menu-items button:hover .menu-icon {
    color: var(--color-text);
  }
</style>
