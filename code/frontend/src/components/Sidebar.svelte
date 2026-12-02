<script lang="ts">
  import NavIcon from './common/NavIcon.svelte';
  import ProfileMenu from './ProfileMenu.svelte';

  interface Props {
    route: string;
    param?: string;
    reviewHasNew: boolean;
    protocolHasNew: boolean;
    lastListRoute: string;
    navigate: (path: string) => void;
  }

  const {
    route,
    param,
    reviewHasNew,
    protocolHasNew,
    lastListRoute,
    navigate,
  }: Props = $props();

  const tabs = [
    { route: 'dashboard', label: 'Dashboard', href: '/dashboard', dot: () => false, icon: 'dashboard' },
    { route: 'protocol', label: 'Protocol', href: '/protocol', dot: () => protocolHasNew, icon: 'protocol' },
    { route: 'review', label: 'Review', href: '/review', dot: () => reviewHasNew, icon: 'review' },
    { route: 'active', label: 'Active', href: '/active', dot: () => false, icon: 'active' },
    { route: 'inactive', label: 'Inactive', href: '/inactive', dot: () => false, icon: 'inactive' },
    { route: 'archived', label: 'Archived', href: '/archived', dot: () => false, icon: 'archived' },
  ];

  const settingsGroups = [
    { id: 'account', title: 'Account', items: [{ id: 'profile', label: 'Password', icon: 'profile' }] },
    {
      id: 'administration',
      title: 'Administration',
      items: [
        { id: 'users', label: 'Users', icon: 'users' },
        { id: 'tokens', label: 'API keys', icon: 'key' },
      ],
    },
  ];

  function handleNavigate(e: MouseEvent, href: string) {
    e.preventDefault();
    navigate(href);
  }
</script>

<nav class="sidebar" aria-label="Main navigation">
  <!-- No header bar (PR-112): the product name heads the navigation, the profile sits at the bottom. -->
  <a href="/dashboard" class="brand" onclick={(e) => handleNavigate(e, '/dashboard')}>ThenTest</a>
  <div class="nav-body">
  {#if route === 'settings'}
    <div class="nav-links">
      <a
        href="/dashboard"
        class="nav-action-back"
        onclick={(e) => handleNavigate(e, '/dashboard')}
      >
        <NavIcon name="back" class="back-icon" />
        <span class="nav-label">Back to App</span>
      </a>
      <hr class="nav-divider" />

      <!-- Two labelled groups of page links (REQ-UI-047, PR-130); links, not tabs. -->
      {#each settingsGroups as group}
        <h2 class="nav-group-title" id="settings-group-{group.id}">{group.title}</h2>
        <ul class="nav-group" aria-labelledby="settings-group-{group.id}">
          {#each group.items as item}
            {@const isActive = (param || 'profile') === item.id}
            <li>
              <a
                href="/settings/{item.id}"
                class:active={isActive}
                aria-current={isActive ? 'page' : undefined}
                onclick={(e) => handleNavigate(e, `/settings/${item.id}`)}
              >
                <NavIcon name={item.icon} />
                <span class="nav-label">{item.label}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/each}
    </div>
  {:else if route === 'playground'}
    <div class="nav-links" role="tablist" aria-label="Playground sections">
      <a
        href="/dashboard"
        class="nav-action-back"
        onclick={(e) => handleNavigate(e, '/dashboard')}
      >
        <NavIcon name="back" class="back-icon" />
        <span class="nav-label">Back to App</span>
      </a>
      <hr class="nav-divider" />
      
      <a href="#section-panel">
        <NavIcon name="panel" />
        <span class="nav-label">Panels</span>
      </a>
      <a href="#section-button">
        <NavIcon name="button" />
        <span class="nav-label">Buttons</span>
      </a>
      <a href="#section-filters">
        <NavIcon name="filter" />
        <span class="nav-label">Filters</span>
      </a>
      <a href="#section-banners">
        <NavIcon name="banner" />
        <span class="nav-label">Banners</span>
      </a>
      <a href="#section-modal">
        <NavIcon name="modal" />
        <span class="nav-label">Modals</span>
      </a>
      <a href="#section-badges">
        <NavIcon name="badge" />
        <span class="nav-label">Badges</span>
      </a>
      <a href="#section-kpis">
        <NavIcon name="kpi" />
        <span class="nav-label">KPI Cards</span>
      </a>
      <a href="#section-attachments">
        <NavIcon name="media" />
        <span class="nav-label">Media</span>
      </a>
      <a href="#section-tables">
        <NavIcon name="table" />
        <span class="nav-label">Tables</span>
      </a>
      <a href="#section-copy-inputs">
        <NavIcon name="copy" />
        <span class="nav-label">Copy Keys</span>
      </a>
      <a href="#section-pagination">
        <NavIcon name="pagination" />
        <span class="nav-label">Pagination</span>
      </a>
    </div>
  {:else}
    <div class="nav-links" role="tablist" aria-label="Main navigation">
      {#each tabs as tab}
        {@const isActive = route === tab.route || (tab.route === 'protocol' && route === 'protocol-filtered') || (route === 'detail' && tab.route === lastListRoute)}
        <a
          href={tab.href}
          class:active={isActive}
          role="tab"
          aria-selected={isActive ? 'true' : 'false'}
          onclick={(e) => handleNavigate(e, tab.href)}
        >
          <NavIcon name={tab.icon} />
          <span class="nav-label">{tab.label}</span>
          {#if tab.dot()}
            <span class="notification-dot" aria-hidden="true"></span>
            <span class="sr-only">(new items)</span>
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
      class:active={route === 'create'}
      onclick={(e) => handleNavigate(e, '/create')}
    >
      <NavIcon name="create" />
      <span class="nav-label">Create</span>
    </a>
  {/if}
  </div>
  <div class="nav-footer">
    <ProfileMenu />
  </div>
</nav>

<style>
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 200px;
    z-index: 100;
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-3);
    border-right: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .sidebar .brand {
    min-height: 0;
    padding: var(--space-2) var(--space-3) var(--space-4);
    color: var(--color-text);
    font-size: var(--font-size-lg);
    font-weight: 600;
    background: transparent;
  }
  .sidebar .brand:hover {
    color: var(--color-primary-text);
    background: transparent;
  }

  .nav-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .nav-footer {
    padding-top: var(--space-3);
    border-top: 1px solid var(--color-border);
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
    /* 44px touch target (WCAG 2.5.8). */
    min-height: 44px;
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
    color: var(--color-primary-text);
    background: var(--color-surface-raised);
    font-weight: 600;
  }

  .nav-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }
  /* Group title in text-muted, not text-disabled — it is real text and needs 4.5 to 1 (INV-A11Y-003). */
  .nav-group-title {
    margin: var(--space-2) 0 var(--space-1);
    padding: 0 var(--space-3);
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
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
    color: var(--color-primary-text);
    background: transparent;
  }
  /* primary-650 like the primary button: white on it is 4.87:1 (INV-A11Y-003, F-FE-082) */
  .sidebar .nav-action.active {
    background: var(--color-primary-650);
    color: var(--color-white);
    border-color: var(--color-primary-650);
  }

  .notification-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-error);
    display: inline-block;
    box-shadow: 0 0 6px color-mix(in srgb, var(--color-error) 60%, transparent);
  }

  :global(.sidebar .nav-icon) {
    flex-shrink: 0;
    opacity: 0.6;
    transition: opacity 150ms ease;
  }
  :global(.sidebar a:hover .nav-icon),
  :global(.sidebar a.active .nav-icon) {
    opacity: 1;
  }
  :global(.sidebar .back-icon) {
    stroke-width: 2.5px;
  }
  /* One breakpoint (REQ-UI-073, PR-127): below 1024 CSS-px the sidebar is an icon rail, so that
     200 % zoom on a 1280px window needs no horizontal page scroll (REQ-A11Y-004). Labels stay in
     the DOM as visually hidden text (accessible name) and show as a tooltip on hover and focus. */
  @media (max-width: 1023px) {
    .sidebar {
      width: 56px;
      padding: var(--space-3) 6px;
    }

    /* "TT" is decoration; the link text "ThenTest" stays the accessible name. */
    .sidebar .brand {
      position: relative;
      justify-content: center;
      padding: var(--space-2) 0 var(--space-4);
      font-size: 0;
    }
    .sidebar .brand::after {
      content: 'TT' / '';
      font-size: var(--font-size-lg);
    }

    .sidebar a,
    .sidebar .nav-action,
    .sidebar .nav-action-back {
      justify-content: center;
      padding: var(--space-2);
    }

    .nav-divider {
      margin: var(--space-3) var(--space-1);
    }

    .nav-label,
    .nav-group-title {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* Tooltip: fixed positioning escapes the scrolling .nav-body; without top it keeps its
       vertical position next to the entry. */
    .sidebar a:hover .nav-label,
    .sidebar a:focus-visible .nav-label {
      position: fixed;
      left: calc(56px + var(--space-2));
      width: auto;
      height: auto;
      margin: 0;
      padding: var(--space-1) var(--space-2);
      overflow: visible;
      clip: auto;
      z-index: 200;
      color: var(--color-text);
      background: var(--color-surface-raised);
      border: 1px solid var(--color-border);
      border-radius: var(--radius);
      font-size: var(--font-size-xs);
      font-weight: 500;
      pointer-events: none;
    }

    .notification-dot {
      position: absolute;
      top: 8px;
      right: 8px;
    }
    .sidebar a {
      position: relative;
    }
  }
</style>
