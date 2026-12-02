<script lang="ts">
  // Connection help shown once, right after an API key is created (REQ-UI-076, PR-130).
  // Variables and endpoint follow cli.md (THENTEST_URL / THENTEST_TOKEN) and mcp.md (POST /mcp, Bearer).
  interface Props {
    token: string
    origin: string
  }

  const { token, origin }: Props = $props()

  let copied = $state<string | null>(null)

  const blocks = $derived([
    {
      id: 'cli',
      title: 'CLI and agent skill',
      label: 'CLI environment',
      text: `export THENTEST_URL=${origin}\nexport THENTEST_TOKEN=${token}`,
    },
    {
      id: 'mcp',
      title: 'MCP client (mcp.json)',
      label: 'MCP client configuration',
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

  async function copy(id: string, text: string) {
    await navigator.clipboard?.writeText(text)
    copied = id
    setTimeout(() => (copied = null), 2000)
  }
</script>

<div class="connect-help">
  <h3>Connect</h3>
  {#each blocks as block (block.id)}
    <div class="block">
      <div class="block-head">
        <span class="block-title" id="connect-{block.id}-title">{block.title}</span>
        <button type="button" class="copy" onclick={() => copy(block.id, block.text)}>
          {copied === block.id ? 'Copied' : `Copy ${block.id === 'cli' ? 'CLI' : 'MCP'} config`}
        </button>
      </div>
      <pre aria-label={block.label}><code>{block.text}</code></pre>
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
  .copy {
    font-size: var(--font-size-xs);
  }
  pre {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    overflow-x: auto;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    font-size: var(--font-size-xs);
  }
</style>
