<script lang="ts">
  import { checkSession, getAuthState } from './lib/auth.svelte'
  import { parseRoute, navigate } from './lib/router.svelte'
  import { fetchInvariants } from './lib/invariants'
  import { getLastSeenAt } from './lib/activity'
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
  import Sidebar from './components/Sidebar.svelte'
  import NotFound from './components/NotFound.svelte'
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

  <div class="app-layout" class:no-sidebar={parsed.route === 'detail' || parsed.route === 'protocol-detail' || parsed.route === 'not-found'}>
    {#if parsed.route !== 'detail' && parsed.route !== 'protocol-detail' && parsed.route !== 'not-found'}
      <Sidebar
        route={parsed.route}
        param={parsed.param}
        reviewHasNew={reviewHasNew}
        protocolHasNew={protocolHasNew}
        lastListRoute={lastListRoute}
        navigate={navigate}
      />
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
      {:else if parsed.route === 'not-found'}
        <NotFound />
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
    color: var(--color-primary-text);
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

</style>
