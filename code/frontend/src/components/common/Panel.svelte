<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    raised?: boolean
    interactive?: boolean
    padding?: string
    children?: Snippet
    header?: Snippet
    footer?: Snippet
  }

  const {
    raised = false,
    interactive = false,
    padding = 'var(--space-4)',
    children,
    header,
    footer,
  }: Props = $props()
</script>

<div
  class="panel"
  class:raised
  class:interactive
>
  {#if header}
    <div class="panel-header" style:padding-left={padding} style:padding-right={padding} style:padding-top={padding} style:padding-bottom="var(--space-3)">
      {@render header()}
    </div>
  {/if}
  
  <div class="panel-content" style:padding={padding} style:padding-top={header ? '0' : padding} style:padding-bottom={footer ? '0' : padding}>
    {#if children}
      {@render children()}
    {/if}
  </div>

  {#if footer}
    <div class="panel-footer" style:padding-left={padding} style:padding-right={padding} style:padding-bottom={padding} style:padding-top="var(--space-3)">
      {@render footer()}
    </div>
  {/if}
</div>

<style>
  .panel {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    transition: transform 120ms cubic-bezier(0.4, 0, 0.2, 1), background-color 120ms ease, border-color 120ms ease;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    width: 100%;
  }

  .panel.raised {
    background: var(--color-surface-raised);
    box-shadow: 0 4px 16px color-mix(in srgb, var(--color-black) 30%, transparent);
  }

  .panel.interactive {
    cursor: pointer;
  }

  .panel.interactive:hover {
    transform: translateY(-1px);
    background: var(--color-surface-raised);
    border-color: color-mix(in srgb, var(--color-primary) 20%, transparent);
  }

  .panel.interactive:active {
    transform: translateY(0) scale(0.995);
  }

  .panel-header {
    border-bottom: 1px solid var(--color-border);
  }

  .panel-footer {
    border-top: 1px solid var(--color-border);
  }

  .panel-content {
    flex: 1;
  }
</style>
