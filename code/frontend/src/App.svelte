<script lang="ts">
  import { checkSession, getAuthState } from './lib/auth.svelte'
  import { parseRoute, navigate } from './lib/router.svelte'
  import { fetchInvariants } from './lib/invariants'
  import { getLastSeenAt } from './lib/activity.svelte'
  import Login from './components/Login.svelte'
  import Invite from './components/Invite.svelte'
  import ResetPassword from './components/ResetPassword.svelte'
  import Settings from './components/Settings.svelte'
  import HeaderDropdown from './components/HeaderDropdown.svelte'
  import InvariantList from './components/InvariantList.svelte'
  import InvariantDetail from './components/InvariantDetail.svelte'
  import InvariantEditor from './components/InvariantEditor.svelte'
  import Dashboard from './components/Dashboard.svelte'
  import ProtocolList from './components/ProtocolList.svelte'
  import ProtocolDetail from './components/ProtocolDetail.svelte'
  import Playground from './components/common/Playground.svelte'
  import type { InvariantStatus } from './lib/types'

  const routeToStatus: Record<string, InvariantStatus> = {
    review: 'pending',
    active: 'active',
    inactive: 'inactive',
    archived: 'archived',
  }

  const authState = $derived(getAuthState())
  const parsed = $derived(parseRoute())

  // Notification dots for tabs
  let reviewHasNew = $state(false)
  let protocolHasNew = $state(false)

  async function checkNotificationDots() {
    try {
      const lastSeenReview = getLastSeenAt('pending') || new Date(0).toISOString()
      const res = await fetchInvariants('pending')
      reviewHasNew = res.data.some(inv => inv.createdAt > lastSeenReview)
    } catch { /* ignore */ }
    // Protocol dot would go here once protocol list is implemented
  }

  $effect(() => {
    if (getAuthState() === 'authenticated') {
      // Re-run checking when the route changes
      const _ = parsed.route
      checkNotificationDots()
    }
  })

  const tabs = [
    { route: 'dashboard', label: 'Dashboard', href: '/dashboard', dot: () => false, icon: 'dashboard' },
    { route: 'protocol', label: 'Protocol', href: '/protocol', dot: () => protocolHasNew, icon: 'protocol' },
    { route: 'review', label: 'Review', href: '/review', dot: () => reviewHasNew, icon: 'review' },
    { route: 'active', label: 'Active', href: '/active', dot: () => false, icon: 'active' },
    { route: 'inactive', label: 'Inactive', href: '/inactive', dot: () => false, icon: 'inactive' },
    { route: 'archived', label: 'Archived', href: '/archived', dot: () => false, icon: 'archived' },
  ]

  // Tabs are active for protocol-filtered too
  const isTabRoute = $derived(
    tabs.some(t => t.route === parsed.route) || parsed.route === 'protocol-filtered' || parsed.route === 'detail'
  )

  $effect(() => {
    checkSession()
  })

  // Clear dot when navigating to the tab
  let lastListRoute = $state('')
  $effect(() => {
    if (parsed.route === 'review') reviewHasNew = false
    if (parsed.route === 'protocol') protocolHasNew = false
    // Track last list route for detail view nav highlighting
    if (routeToStatus[parsed.route]) {
      lastListRoute = parsed.route
      try {
        sessionStorage.setItem('lastInvariantListRoute', parsed.route)
      } catch { /* ignore */ }
    }
  })
</script>

<a class="skip-link" href="#main">Skip to content</a>

{#if authState === 'loading'}
  <div class="loading">
    <p>Loading...</p>
  </div>
{:else if parsed.route === 'invite' && parsed.param}
  <Invite token={parsed.param} />
{:else if parsed.route === 'reset' && parsed.param}
  <ResetPassword token={parsed.param} />
{:else if authState === 'unauthenticated'}
  <Login />
{:else}
  <header>
    <div class="header-row-1">
      <div class="brand-container">
        <a href="/dashboard" class="brand-link" onclick={(e) => { e.preventDefault(); navigate('/dashboard') }}>
          <span class="brand">ThenTest</span>
        </a>
      </div>
      <div class="header-actions">
        <HeaderDropdown />
      </div>
    </div>
  </header>

  <div class="app-layout" class:no-sidebar={parsed.route === 'detail' || parsed.route === 'protocol-detail'}>
    {#if parsed.route !== 'detail' && parsed.route !== 'protocol-detail'}
      <nav class="sidebar" aria-label="Main navigation">
        {#if parsed.route === 'settings'}
          <div class="nav-links" role="tablist" aria-label="Settings pages">
            <a
              href="/dashboard"
              class="nav-action-back"
              onclick={(e) => { e.preventDefault(); navigate('/dashboard') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
              <span>Back to App</span>
            </a>
            <hr class="nav-divider" />
            
            <a
              href="/settings/profile"
              class:active={parsed.param === 'profile' || !parsed.param}
              role="tab"
              aria-selected={parsed.param === 'profile' || !parsed.param ? 'true' : 'false'}
              onclick={(e) => { e.preventDefault(); navigate('/settings/profile') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              <span>Profile</span>
            </a>
            <a
              href="/settings/users"
              class:active={parsed.param === 'users'}
              role="tab"
              aria-selected={parsed.param === 'users' ? 'true' : 'false'}
              onclick={(e) => { e.preventDefault(); navigate('/settings/users') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              <span>Users</span>
            </a>
            <a
              href="/settings/tokens"
              class:active={parsed.param === 'tokens'}
              role="tab"
              aria-selected={parsed.param === 'tokens' ? 'true' : 'false'}
              onclick={(e) => { e.preventDefault(); navigate('/settings/tokens') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
              <span>API keys</span>
            </a>
            <a
              href="/settings/log"
              class:active={parsed.param === 'log'}
              role="tab"
              aria-selected={parsed.param === 'log' ? 'true' : 'false'}
              onclick={(e) => { e.preventDefault(); navigate('/settings/log') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="11" y2="17"/></svg>
              <span>Audit log</span>
            </a>
          </div>
        {:else if parsed.route === 'playground'}
          <div class="nav-links" role="tablist" aria-label="Playground sections">
            <a
              href="/dashboard"
              class="nav-action-back"
              onclick={(e) => { e.preventDefault(); navigate('/dashboard') }}
            >
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
              <span>Back to App</span>
            </a>
            <hr class="nav-divider" />
            
            <a href="#section-panel">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/></svg>
              <span>Panels</span>
            </a>
            <a href="#section-button">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="9" width="12" height="6" rx="2"/></svg>
              <span>Buttons</span>
            </a>
            <a href="#section-filters">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
              <span>Filters</span>
            </a>
            <a href="#section-banners">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="11" y2="17"/></svg>
              <span>Banners</span>
            </a>
            <a href="#section-modal">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/></svg>
              <span>Modals</span>
            </a>
            <a href="#section-badges">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>
              <span>Badges</span>
            </a>
            <a href="#section-kpis">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/></svg>
              <span>KPI Cards</span>
            </a>
            <a href="#section-attachments">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
              <span>Media</span>
            </a>
            <a href="#section-tables">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="15" y2="16"/><line x1="9" y1="8" x2="15" y2="8"/></svg>
              <span>Tables</span>
            </a>
            <a href="#section-copy-inputs">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span>Copy Keys</span>
            </a>
            <a href="#section-pagination">
              <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="18" x2="20" y2="18"/></svg>
              <span>Pagination</span>
            </a>
          </div>
        {:else}
          <div class="nav-links" role="tablist" aria-label="Main navigation">
            {#each tabs as tab, i}
              {@const isActive = parsed.route === tab.route || (tab.route === 'protocol' && parsed.route === 'protocol-filtered') || (parsed.route === 'detail' && tab.route === lastListRoute)}
              <a
                href={tab.href}
                class:active={isActive}
                role="tab"
                aria-selected={isActive ? 'true' : 'false'}
                onclick={(e) => { e.preventDefault(); navigate(tab.href) }}
              >
                {#if tab.icon === 'dashboard'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>
                {:else if tab.icon === 'protocol'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                {:else if tab.icon === 'review'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                {:else if tab.icon === 'active'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                {:else if tab.icon === 'inactive'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                {:else if tab.icon === 'archived'}
                  <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
                {/if}
                <span>{tab.label}</span>
                {#if tab.dot()}
                  <span class="notification-dot" aria-label="New items"></span>
                {/if}
              </a>
              {#if tab.route === 'protocol'}
                <hr class="nav-divider" />
              {/if}
            {/each}
          </div>
          <hr class="nav-divider" />
          <a
            href="/create"
            class="nav-action"
            class:active={parsed.route === 'create'}
            onclick={(e) => { e.preventDefault(); navigate('/create') }}
          >
            <svg class="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span>Create</span>
          </a>
        {/if}
      </nav>
    {/if}

    <main id="main">
      {#if parsed.route === 'settings'}
        <Settings />
      {:else if parsed.route === 'playground'}
        <Playground />
      {:else if parsed.route === 'create'}
        <InvariantEditor />
      {:else if parsed.route === 'edit' && parsed.param}
        <InvariantEditor id={parsed.param} />
      {:else if parsed.route === 'detail' && parsed.param}
        <InvariantDetail id={parsed.param} />
      {:else if parsed.route === 'protocol-detail' && parsed.param}
        <ProtocolDetail id={parsed.param} />
      {:else if parsed.route === 'dashboard'}
        <Dashboard />
      {:else if parsed.route === 'protocol'}
        <ProtocolList />
      {:else if parsed.route === 'protocol-filtered' && parsed.param}
        <ProtocolList invariantId={parsed.param} />
      {:else if routeToStatus[parsed.route]}
        <InvariantList status={routeToStatus[parsed.route]} />
      {:else}
        <div class="content">
          <p>Coming soon.</p>
        </div>
      {/if}
    </main>
  </div>
{/if}

<style>
  .loading {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    color: var(--color-text-muted);
  }

  header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 100;
    background: rgba(28, 30, 36, 0.8);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--color-border);
  }

  .header-row-1 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-2) var(--space-4);
    height: 48px;
  }

  .brand-container {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .brand-link {
    color: inherit;
    text-decoration: none;
    display: flex;
    align-items: center;
    transition: color 150ms ease;
  }
  .brand-link:hover {
    color: var(--color-primary);
  }

  .brand {
    font-weight: 600;
    font-size: var(--font-size-lg);
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .app-layout {
    display: flex;
    margin-top: 49px; /* header height + border */
    min-height: calc(100dvh - 49px);
  }

  .sidebar {
    position: fixed;
    top: 49px;
    left: 0;
    bottom: 0;
    width: 180px;
    display: flex;
    flex-direction: column;
    padding: var(--space-4) var(--space-3);
    border-right: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .nav-links {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .sidebar a {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    color: var(--color-text-muted);
    text-decoration: none;
    font-size: var(--font-size-sm);
    font-weight: 500;
    border-radius: var(--radius);
    transition: all 150ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .sidebar a:hover {
    color: var(--color-text);
    background: var(--color-surface-raised);
  }
  .sidebar a.active {
    color: var(--color-primary);
    background: var(--color-surface-raised);
    font-weight: 600;
  }

  .nav-icon {
    flex-shrink: 0;
    opacity: 0.6;
    transition: opacity 150ms ease;
  }
  .sidebar a:hover .nav-icon,
  .sidebar a.active .nav-icon {
    opacity: 1;
  }

  .nav-divider {
    border: none;
    border-top: 1px solid var(--color-border);
    margin: var(--space-3) var(--space-3);
  }

  .sidebar .nav-action,
  .sidebar .nav-action-back {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--space-2);
    margin-top: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-text);
    font-weight: 600;
    text-decoration: none;
  }
  .sidebar .nav-action:hover,
  .sidebar .nav-action-back:hover {
    border-color: var(--color-primary);
    color: var(--color-primary);
    background: transparent;
  }
  .sidebar .nav-action.active {
    background: var(--color-primary);
    color: white;
    border-color: var(--color-primary);
  }

  main {
    flex: 1;
    margin-left: 180px;
    transition: margin-left 150ms ease;
  }
  .no-sidebar main {
    margin-left: 0;
  }

  .content {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    width: 100%;
  }

  .notification-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ef4444;
    display: inline-block;
    box-shadow: 0 0 6px rgba(239, 68, 68, 0.6);
  }
</style>
