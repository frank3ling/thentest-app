<script lang="ts">
  import { fetchLicenseStatus, type LicenseStatus } from '../lib/license'
  import Panel from './common/Panel.svelte'
  import Button from './common/Button.svelte'
  import InlineBanner from './common/InlineBanner.svelte'
  import { formatDate } from '../lib/date'

  let status = $state<LicenseStatus | null>(null)
  let error = $state('')
  let loading = $state(true)

  const UPGRADE_SUBJECT = 'Request: ThenTest Pro License'
  const UPGRADE_BODY =
    'Hi Frank,\n\nI would like to upgrade my ThenTest instance to Pro.\n\nCompany Name:\nBilling Address:\nVAT ID (if applicable):\n\nBest regards,\n[Name]'
  const UPGRADE_MAILTO = `mailto:billing@thentest.com?subject=${encodeURIComponent(UPGRADE_SUBJECT)}&body=${encodeURIComponent(UPGRADE_BODY)}`

  async function load() {
    loading = true
    error = ''
    try {
      status = await fetchLicenseStatus()
    } catch (err: any) {
      error = err.message || 'Failed to load license status.'
    } finally {
      loading = false
    }
  }

  load()
</script>

<section>
  <h2>License</h2>
  <div class="header-info">
    <p class="hint">View your current license tier and manage your subscription.</p>
  </div>

  <div class="panel-container">
    <Panel padding="var(--space-6)">
      {#if loading}
        <p class="hint">Loading…</p>
      {:else if error}
        <InlineBanner type="error" message={error} />
      {:else if status}
        {#if status.invalidLicensePresent}
          <InlineBanner
            type="warning"
            message="The configured license is invalid or expired — running in Free tier fallback."
          />
        {/if}

        <div class="tier-row">
          <span class="tier-badge tier-{status.tier}">
            {status.tier === 'pro' ? 'Pro Tier' : 'Free Tier'}
          </span>
        </div>

        {#if status.tier === 'pro'}
          <dl class="license-details">
            {#if status.licensee}
              <div class="detail">
                <dt>Licensed to</dt>
                <dd>{status.licensee}</dd>
              </div>
            {/if}
            {#if status.expiresAt}
              <div class="detail">
                <dt>Expires</dt>
                <dd>{formatDate(status.expiresAt)}</dd>
              </div>
            {/if}
          </dl>
        {:else}
          <p class="hint">
            The core engine is fully unlocked and unlimited on Free. Pro adds SSO, an
            audit log, signed exports, and compliance features for teams.
          </p>
          <Button variant="primary" onclick={() => (window.location.href = UPGRADE_MAILTO)}>
            Upgrade to Pro (4,800 € / year)
          </Button>
        {/if}
      {/if}
    </Panel>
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

  .panel-container {
    max-width: 440px;
    width: 100%;
  }

  .tier-row {
    margin-bottom: var(--space-4);
  }

  .tier-badge {
    display: inline-block;
    font-size: var(--font-size-base);
    font-weight: 700;
    padding: var(--space-2) var(--space-4);
    border-radius: 4px;
  }

  .tier-badge.tier-free {
    background: var(--color-surface);
    color: var(--color-text);
    border: 1px solid var(--color-border);
  }

  .tier-badge.tier-pro {
    background: rgba(52, 211, 153, 0.12);
    color: #a7f3d0;
    border: 1px solid #34d399;
  }

  .license-details {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0 0 var(--space-4) 0;
  }

  .detail {
    display: flex;
    justify-content: space-between;
    gap: var(--space-4);
  }

  dt {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  dd {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--color-text);
    font-weight: 500;
  }
</style>
