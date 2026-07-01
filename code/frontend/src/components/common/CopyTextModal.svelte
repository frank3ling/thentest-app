<script lang="ts">
  import Modal from './Modal.svelte'

  interface Props {
    isOpen: boolean
    title: string
    warningText?: string
    value: string
    copyText?: string
    onclose: () => void
  }

  const {
    isOpen,
    title,
    warningText = '',
    value,
    copyText = 'Copy',
    onclose,
  }: Props = $props()

  function copyToClipboard() {
    navigator.clipboard.writeText(value)
    onclose()
  }
</script>

<Modal {isOpen} {title} {onclose}>
  {#if warningText}
    <p id="copy-modal-hint" class="hint warning-text" style="margin: 0 0 var(--space-4) 0; color: var(--color-warning, #f59e0b); font-size: var(--font-size-sm); line-height: 1.5;">
      {warningText}
    </p>
  {/if}
  <div class="link-row" style="display: flex; gap: var(--space-2); width: 100%;">
    <input
      type="text"
      id="copy-modal-input"
      readonly
      {value}
      aria-label="Text to copy"
      aria-describedby={warningText ? 'copy-modal-hint' : undefined}
      style="flex: 1; min-width: 0;"
    />
    <button class="primary" onclick={copyToClipboard}>
      {copyText}
    </button>
  </div>
</Modal>
