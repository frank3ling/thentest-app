<script lang="ts">
  import { navigate } from '../../lib/router.svelte'
  import Panel from './Panel.svelte'
  import Button from './Button.svelte'
  import FilterBar from './FilterBar.svelte'
  import FilterSelect from './FilterSelect.svelte'
  import InlineBanner from './InlineBanner.svelte'
  import Modal from './Modal.svelte'
  import SeverityBadge from './SeverityBadge.svelte'
  import ResultBadge from './ResultBadge.svelte'
  import StatusBadge from './StatusBadge.svelte'
  import AttachmentCard from './AttachmentCard.svelte'
  import KpiCard from './KpiCard.svelte'
  import Pagination from './Pagination.svelte'

  // Pagination state
  let playgroundPage = $state(1)

  // Filter state
  let filterVal = $state('')
  const filterOptions = [
    { value: 'critical', label: 'Critical' },
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' }
  ]

  // Banner states
  let showBanners = $state(true)
  let bannerTriggerCount = $state(0)

  // Modal state
  let isModalOpen = $state(false)

  // Dummy attachments
  const dummyAttachments = [
    {
      // Local sample instead of a remote image: the Free build loads no external resources (INV-COMPL-002)
      url: '/playground-sample.svg',
      type: 'image' as const,
      name: 'screenshot-verification-run-1.png',
      sizeBytes: 154231
    },
    {
      // Same-origin placeholder (not shipped): demonstrates the player without an external request
      url: '/playground-sample.webm',
      type: 'video' as const,
      name: 'agent-recording.mp4',
      sizeBytes: 1048576
    },
    {
      url: 'https://github.com/frank3ling/thentest-app/blob/main/README.md',
      type: 'other' as const,
      name: 'playwright-runner-log.txt',
      sizeBytes: 12450
    }
  ]

  // Copy input demo state
  let playgroundToken = $state('tt_tok_7c9f8a84b12c938d40e941198f12a1f0a1c')
  let copyStatus = $state('Copy')
  let copyAriaLive = $state('')

  function copyPlaygroundToken() {
    navigator.clipboard.writeText(playgroundToken)
    copyStatus = 'Copied!'
    copyAriaLive = 'Token copied to clipboard successfully.'
    setTimeout(() => {
      copyStatus = 'Copy'
      copyAriaLive = ''
    }, 2000)
  }
</script>

<div class="playground-container">
  <header class="playground-header">
    <div class="title-row">
      <h1>Developer Playground</h1>
      <span class="badge">Storybook Light</span>
    </div>
    <p class="subtitle">Visuelle Verifikation und E2E-Testziel für die ThenTest UI-Komponentenbibliothek.</p>
  </header>

  <div class="playground-grid">
    <!-- Panel Section -->
    <section class="playground-section" id="section-panel">
      <h2>1. Panels (<code class="code-ref">&lt;Panel&gt;</code>)</h2>
      <div class="demo-box">
        <Panel>
          <p>Standard Panel (Default). Kapselt Hintergrund und Ränder.</p>
        </Panel>
        
        <Panel raised={true}>
          <p>Raised Panel. Für erhöhte Kontraste und Schattierungen.</p>
        </Panel>

        <Panel interactive={true}>
          <p>Interactive Panel. Hat einen Hover- und Klick-Zustand (translatiert dezent).</p>
        </Panel>
      </div>

      <div class="demo-box">
        <Panel>
          {#snippet header()}
            <h3>Panel Header</h3>
          {/snippet}
          <p>Panel mit Edge-to-Edge Header und Footer. Perfekt für Cards.</p>
          {#snippet footer()}
            <p class="muted">Panel Footer Info</p>
          {/snippet}
        </Panel>
      </div>
    </section>

    <!-- Button Section -->
    <section class="playground-section" id="section-button">
      <h2>2. Buttons (<code class="code-ref">&lt;Button&gt;</code>)</h2>
      <div class="demo-box row">
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="ghost">Ghost</Button>
      </div>
      <div class="demo-box row">
        <Button variant="primary" disabled={true}>Primary Disabled</Button>
        <Button variant="secondary" disabled={true}>Secondary Disabled</Button>
      </div>
      <div class="demo-box row">
        <Button variant="primary" loading={true}>Primary Loading</Button>
        <Button variant="secondary" loading={true}>Secondary Loading</Button>
      </div>
    </section>

    <!-- Filter Bar Section -->
    <section class="playground-section" id="section-filters">
      <h2>3. Filters (<code class="code-ref">&lt;FilterBar&gt;</code> & <code class="code-ref">&lt;FilterSelect&gt;</code>)</h2>
      <div class="demo-box">
        <FilterBar>
          <FilterSelect
            bind:value={filterVal}
            options={filterOptions}
            ariaLabel="Filter by severity"
            placeholder="Severity"
          />
          <Button variant="secondary" onclick={() => filterVal = ''} disabled={filterVal === ''}>
            Reset Filter
          </Button>
        </FilterBar>
        <p>Aktiver Filter-Wert: <strong class="code-ref" id="filter-value-display">{filterVal || '—'}</strong></p>
      </div>
    </section>

    <!-- Banners Section -->
    <section class="playground-section" id="section-banners">
      <h2>4. Banners (<code class="code-ref">&lt;InlineBanner&gt;</code>)</h2>
      <div class="demo-box">
        <Button onclick={() => { showBanners = !showBanners; bannerTriggerCount++ }} variant="secondary">
          Toggle / Re-trigger Banners
        </Button>
      </div>
      {#if showBanners}
        <div class="demo-box">
          <InlineBanner type="success" message="Success Banner: Aktion erfolgreich ausgeführt. (Auto-dismiss in 4s)" />
          <InlineBanner type="error" message="Error Banner: Ein kritischer Fehler ist aufgetreten." />
          <InlineBanner type="warning" message="Warning Banner: Diese Aktion kann nicht rückgängig gemacht werden." />
          <InlineBanner type="info" message="Info Banner: Es gibt neue Updates in der Warteschlange." />
        </div>
      {/if}
    </section>

    <!-- Modal Section -->
    <section class="playground-section" id="section-modal">
      <h2>5. Modals (<code class="code-ref">&lt;Modal&gt;</code>)</h2>
      <div class="demo-box">
        <Button id="open-modal-btn" onclick={() => isModalOpen = true} variant="primary">
          Open Test Modal
        </Button>
      </div>

      <Modal
        isOpen={isModalOpen}
        title="Visual Test Modal"
        onclose={() => isModalOpen = false}
      >
        <p>Dieses Modal wurde für A11y- und Funktionstests entworfen. Drücke <kbd>Esc</kbd> zum Schließen.</p>
        <div style="margin-top: var(--space-4);">
          <input type="text" placeholder="Fokus-Eingabefeld 1" class="playground-input" />
        </div>
        <div style="margin-top: var(--space-2);">
          <input type="text" placeholder="Fokus-Eingabefeld 2" class="playground-input" />
        </div>

        {#snippet actions()}
          <Button id="modal-cancel-btn" onclick={() => isModalOpen = false} variant="secondary">Cancel</Button>
          <Button id="modal-confirm-btn" onclick={() => isModalOpen = false} variant="primary">Confirm</Button>
        {/snippet}
      </Modal>
    </section>

    <!-- Badges Section -->
    <section class="playground-section" id="section-badges">
      <h2>6. Badges & Indicators (<code class="code-ref">Badge</code>)</h2>
      <div class="demo-box">
        <h3>Severity Badges</h3>
        <div class="demo-box row">
          <SeverityBadge severity="critical" />
          <SeverityBadge severity="high" />
          <SeverityBadge severity="medium" />
          <SeverityBadge severity="low" />
        </div>
      </div>
      <div class="demo-box" style="margin-top: var(--space-4);">
        <h3>Status Badges</h3>
        <div class="demo-box row">
          <StatusBadge status="pending" />
          <StatusBadge status="active" />
          <StatusBadge status="inactive" />
          <StatusBadge status="archived" />
        </div>
      </div>
      <div class="demo-box" style="margin-top: var(--space-4);">
        <h3>Result Badges</h3>
        <div class="demo-box row">
          <ResultBadge result="passed" />
          <ResultBadge result="failed" />
          <ResultBadge result="not-testable" />
        </div>
      </div>
    </section>

    <!-- KPI Cards Section -->
    <section class="playground-section" id="section-kpis">
      <h2>7. KPI Cards (<code class="code-ref">&lt;KpiCard&gt;</code>)</h2>
      <p class="subtitle" style="margin-bottom: var(--space-4);">
        KPI Info-Blöcke zur Visualisierung wichtiger Metriken mit optionalen Icons und Farb-Varianten.
      </p>
      <div class="demo-box row" style="max-width: 100%;">
        <div style="flex: 1; min-width: 200px;">
          <KpiCard title="System Quality" value="98%" variant="success">
            {#snippet icon()}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
            {/snippet}
          </KpiCard>
        </div>
        <div style="flex: 1; min-width: 200px;">
          <KpiCard title="Failing Invariants" value="3" variant="danger">
            {#snippet icon()}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            {/snippet}
          </KpiCard>
        </div>
        <div style="flex: 1; min-width: 200px;">
          <KpiCard title="Pending Review" value="12" variant="warning">
            {#snippet icon()}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            {/snippet}
          </KpiCard>
        </div>
        <div style="flex: 1; min-width: 200px;">
          <KpiCard title="Active Invariants" value="45" variant="neutral">
            {#snippet icon()}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            {/snippet}
          </KpiCard>
        </div>
      </div>
    </section>

    <!-- Media & Attachments Section -->
    <section class="playground-section" id="section-attachments">
      <h2>8. Media & Attachments (<code class="code-ref">&lt;AttachmentCard&gt;</code>)</h2>
      <div class="demo-box" style="max-width: 100%;">
        <AttachmentCard attachments={dummyAttachments} />
      </div>
    </section>

    <!-- Tables & Hover Effects Section -->
    <section class="playground-section" id="section-tables">
      <h2>9. Tables & Hover Effects (Standard Table)</h2>
      <p class="subtitle" style="margin-bottom: var(--space-4);">
        Standardisiertes Tabellenlayout mit getrennten, abgerundeten Zeilen und Kupfer/Terracotta Hover-Glow-Effekt.
      </p>
      <div class="table-wrapper">
        <table aria-label="Demo table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Status</th>
              <th scope="col">Last Tested</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="font-weight: 500;">User Authentication Flow</td>
              <td><StatusBadge status="active" label="Active" /></td>
              <td class="muted-text">10 mins ago</td>
              <td>
                <Button size="small" variant="secondary">Run</Button>
              </td>
            </tr>
            <tr>
              <td style="font-weight: 500;">Checkout Integrity Check</td>
              <td><StatusBadge status="inactive" label="Inactive" /></td>
              <td class="muted-text">2 hours ago</td>
              <td>
                <Button size="small" variant="secondary">Run</Button>
              </td>
            </tr>
            <tr>
              <td style="font-weight: 500;">DB Consistency Monitor</td>
              <td><StatusBadge status="pending" label="Pending" /></td>
              <td class="muted-text">Never</td>
              <td>
                <Button size="small" variant="secondary">Run</Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Accessible Copy-Inputs Section -->
    <section class="playground-section" id="section-copy-inputs">
      <h2>10. Accessible Copy-Inputs (<code class="code-ref">F-FE-018</code>)</h2>
      <p class="subtitle" style="margin-bottom: var(--space-4);">
        Barrierefreie, schreibgeschützte Eingabefelder zur sicheren Anzeige und einfachen Kopie von API-Keys, Links oder Tokens.
      </p>
      <div class="demo-box" style="max-width: 100%;">
        <div class="copy-input-container">
          <label for="playground-token-input" class="copy-input-label">System Token Key</label>
          <p id="playground-token-hint" class="hint" style="margin-bottom: var(--space-2);">
            This is a sensitive read-only token. Click the copy button to copy it to your clipboard.
          </p>
          <div class="link-row" style="margin-top: 0;">
            <input
              type="text"
              id="playground-token-input"
              readonly
              value={playgroundToken}
              aria-describedby="playground-token-hint"
              style="width: 100%;"
            />
            <Button variant="primary" onclick={copyPlaygroundToken}>
              {copyStatus}
            </Button>
          </div>
          <div class="sr-only" aria-live="polite" role="status">
            {copyAriaLive}
          </div>
        </div>
      </div>
    </section>

    <!-- Pagination Section -->
    <section class="playground-section" id="section-pagination">
      <h2>11. Pagination (<code class="code-ref">global.css</code>)</h2>
      <p class="subtitle" style="margin-bottom: var(--space-4);">
        Standardisiertes, zentriertes Paginations-Layout unter Verwendung der standardmäßigen Button-Komponenten und stabiler Text-Breite.
      </p>
      <div class="demo-box" style="max-width: 100%;">
        <Pagination
          page={playgroundPage}
          totalPages={4}
          total={85}
          unit="items"
          onchange={(p) => playgroundPage = p}
        />
      </div>
    </section>
  </div>
</div>

<style>
  /* Table styles are global */
  .muted-text {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
  }

  .playground-container {
    max-width: 1280px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    width: 100%;
  }

  .playground-header {
    border-bottom: 1px solid var(--color-border);
    padding-bottom: var(--space-6);
    margin-bottom: var(--space-8);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    flex-wrap: wrap;
    margin-bottom: var(--space-2);
  }

  .title-row h1 {
    font-size: var(--font-size-2xl);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .badge {
    background: color-mix(in srgb, var(--color-primary) 15%, transparent);
    color: var(--color-primary-text);
    border: 1px solid color-mix(in srgb, var(--color-primary) 30%, transparent);
    border-radius: 4px;
    padding: 2px 8px;
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
  }

  .subtitle {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
  }

  .playground-grid {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .playground-section {
    border: 1px solid var(--color-border-subtle);
    border-radius: var(--radius);
    padding: var(--space-6);
    background: color-mix(in srgb, var(--color-white) 1%, transparent);
  }

  .playground-section h2 {
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-text);
    margin-bottom: var(--space-4);
    border-bottom: 1px solid var(--color-border-subtle);
    padding-bottom: var(--space-2);
  }

  .demo-box {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin-bottom: var(--space-4);
    max-width: 600px;
  }

  .demo-box.row {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
  }

  .code-ref {
    font-family: var(--font-mono);
    color: var(--color-secondary-text);
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 0.9em;
  }

  kbd {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: 3px;
    padding: 1px 4px;
    font-family: var(--font-mono);
    font-size: 0.85em;
  }

  .playground-input {
    width: 100%;
  }

  .muted {
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    margin: 0;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }

  .copy-input-container {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-4);
    max-width: 600px;
    width: 100%;
  }

  .copy-input-label {
    display: block;
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
    margin-bottom: var(--space-1);
  }
</style>
