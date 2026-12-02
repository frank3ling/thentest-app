<script lang="ts">
  import { checkSession, getAuthState } from './lib/auth.svelte'
  import { parseRoute, navigate, getPath } from './lib/router.svelte'
  import { pageTitle, pageTopic } from './lib/page-title'
  import { tick } from 'svelte'
  import { fetchInvariants } from './lib/invariants'
  import { getLastSeenAt } from './lib/activity'
  import Login from './components/Login.svelte'
  import Invite from './components/Invite.svelte'
  import ResetPassword from './components/ResetPassword.svelte'
  import Settings from './components/Settings.svelte'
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

  // REQ-A11Y-016 (F-FE-090): one descriptive title per page; while the session check runs the
  // static title from index.html stays.
  $effect(() => {
    if (authState !== 'loading') document.title = pageTitle(parsed, authState)
  })

  // REQ-A11Y-018 (PR-132): after a route change between signed-in pages (click, back/forward, or a
  // change following a dialog) focus moves to <main>, which is named after the page (REQ-A11Y-019).
  // Not on the first signed-in render (initial load, right after login). tick(): run after a closing
  // dialog has removed `inert` from #app.
  let mainEl = $state<HTMLElement | null>(null)
  let lastSignedInPath: string | null = null
  $effect(() => {
    const path = getPath()
    if (authState !== 'authenticated') {
      lastSignedInPath = null
      return
    }
    if (lastSignedInPath !== null && lastSignedInPath !== path) {
      tick().then(() => mainEl?.focus())
    }
    lastSignedInPath = path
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

  <div class="app-layout">
    <Sidebar
      route={parsed.route}
      param={parsed.param}
      reviewHasNew={reviewHasNew}
      protocolHasNew={protocolHasNew}
      lastListRoute={lastListRoute}
      navigate={navigate}
    />

    <main id="main" tabindex="-1" aria-label={pageTopic(parsed)} bind:this={mainEl}>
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

  .app-layout {
    display: flex;
    min-height: 100dvh;
  }

  main {
    flex: 1;
    min-width: 0;
    margin-left: 200px; /* sidebar width */
  }

  /* Icon rail below 1024 CSS-px (REQ-UI-073, PR-127). */
  @media (max-width: 1023px) {
    main {
      margin-left: 56px;
    }
  }

  .content {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    width: 100%;
  }

</style>
