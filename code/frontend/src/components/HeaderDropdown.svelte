<script lang="ts">
  import { getCurrentUser, logout } from '../lib/auth.svelte'
  import { navigate } from '../lib/router.svelte'
  import Modal from './common/Modal.svelte'

  // Free-tier build identity shown in the About modal (F-FE-042, licensing.md).
  const APP_VERSION = 'v1.0.0-free'
  const ISSUES_URL = 'https://github.com/frank3ling/thentest/issues'
  const DISCUSSIONS_URL = 'https://github.com/frank3ling/thentest/discussions'

  let open = $state(false)
  let aboutOpen = $state(false)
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

  function openAbout() {
    close()
    aboutOpen = true
  }

  async function handleLogout() {
    close()
    await logout()
  }
</script>

<div class="dropdown-wrapper">
  <button
    class="avatar-btn"
    bind:this={avatarBtn}
    onclick={toggle}
    aria-label="User menu"
    aria-expanded={open}
    aria-haspopup="true"
  >
    <span class="avatar">{initials}</span>
  </button>

  {#if open}
    <div class="dropdown">
      {#if user}
        <div class="identity">
          <span class="email">{user.email}</span>
        </div>
      {/if}
      <div class="menu-items">
        <a href="/settings" onclick={(e) => { e.preventDefault(); navigate('/settings'); close() }}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          <span>Settings</span>
        </a>
        {#if import.meta.env.DEV}
          <a href="/playground" onclick={(e) => { e.preventDefault(); navigate('/playground'); close() }}>
            <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
            <span>Playground</span>
          </a>
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" onclick={close}>
            <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <span>OpenAPI Spec</span>
          </a>
        {/if}
        <a href={ISSUES_URL} target="_blank" rel="noreferrer" onclick={close}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Report an issue</span>
        </a>
        <a href={DISCUSSIONS_URL} target="_blank" rel="noreferrer" onclick={close}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span>Discussions</span>
        </a>
        <button onclick={openAbout}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          <span>About</span>
        </button>
        <button onclick={handleLogout}>
          <svg class="menu-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          <span>Sign out</span>
        </button>
      </div>
    </div>
  {/if}
</div>

<Modal isOpen={aboutOpen} title="About ThenTest" onclose={() => (aboutOpen = false)}>
  <div class="about-body">
    <p><strong>ThenTest Core</strong> <span class="muted">{APP_VERSION}</span></p>
    <p class="muted">Invariant-based test management. Built by Frank Dreiling.</p>
    <p class="muted">Licensed under FSL-1.1-Apache-2.0 (converts to Apache 2.0 two years after each release).</p>
    <div class="about-links">
      <a href={ISSUES_URL} target="_blank" rel="noreferrer">Report an issue</a>
      <a href={DISCUSSIONS_URL} target="_blank" rel="noreferrer">Discussions</a>
    </div>
  </div>
</Modal>

<style>
  .dropdown-wrapper {
    position: relative;
  }

  .avatar-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    padding: 0;
    cursor: pointer;
  }

  .avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--color-primary);
    color: white;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.5px;
    user-select: none;
    transition: all 120ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .avatar-btn:hover .avatar {
    background: var(--color-primary-600);
  }
  .avatar-btn:active .avatar {
    transform: scale(0.95);
  }

  .dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + var(--space-2));
    min-width: 200px;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    z-index: 300;
    overflow: hidden;
  }

  .identity {
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--color-border-subtle);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .email {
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

  .about-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
  }
  .about-body p {
    margin: 0;
  }
  .about-body .muted {
    color: var(--color-text-muted);
  }
  .about-links {
    display: flex;
    gap: var(--space-4);
    margin-top: var(--space-2);
  }
  .about-links a {
    color: var(--color-primary);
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
