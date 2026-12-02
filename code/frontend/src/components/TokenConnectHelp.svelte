<script lang="ts">
  // Connection help shown once, right after an API key is created (REQ-UI-076, PR-130).
  // Variables and endpoint follow cli.md (THENTEST_URL / THENTEST_TOKEN) and mcp.md (POST /mcp, Bearer).
  import Button from './common/Button.svelte'

  interface Props {
    token: string
    origin: string
    /** Copies and announces the result in the dialog's status region (REQ-A11Y-014). */
    copy: (text: string) => void
  }

  const { token, origin, copy }: Props = $props()

  const blocks = $derived([
    {
      id: 'cli',
      title: 'CLI and agent skill',
      button: 'Copy CLI config',
      text: `export THENTEST_URL=${origin}\nexport THENTEST_TOKEN=${token}`,
    },
    {
      id: 'mcp',
      title: 'MCP client (mcp.json)',
      button: 'Copy MCP config',
      text: JSON.stringify(
        {
          mcpServers: {
            thentest: { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token}` } },
          },
        },
        null,
        2,
      ),
    },
  ])
</script>

<div class="connect-help">
  <h3>Connect</h3>
  {#each blocks as block (block.id)}
    <div class="block">
      <div class="block-head">
        <span class="block-title" id="connect-{block.id}-title">{block.title}</span>
        <Button size="small" variant="secondary" onclick={() => copy(block.text)}>{block.button}</Button>
      </div>
      <!-- Named, focusable region: the block scrolls sideways, keyboard users must reach it
           (WCAG 2.1.1, scrollable region) — so the tabindex on a non-interactive element is intended. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="code" role="region" aria-labelledby="connect-{block.id}-title" tabindex="0">
        <pre><code>{block.text}</code></pre>
      </div>
    </div>
  {/each}
</div>

<style>
  .connect-help {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border-subtle);
  }
  h3 {
    margin: 0;
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
  }
  .block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-1);
  }
  .block-title {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }
  .code {
    overflow-x: auto;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }
  pre {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-xs);
  }
</style>
