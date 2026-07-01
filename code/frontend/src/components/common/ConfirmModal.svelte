<script lang="ts">
  import Modal from './Modal.svelte'

  interface Props {
    isOpen: boolean
    title: string
    message: string
    loading?: boolean
    confirmText?: string
    cancelText?: string
    onconfirm: () => void
    oncancel: () => void
  }

  const {
    isOpen,
    title,
    message,
    loading = false,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    onconfirm,
    oncancel,
  }: Props = $props()
</script>

<Modal {isOpen} {title} onclose={oncancel}>
  <p style="margin: 0; line-height: 1.5; color: var(--color-text-muted); font-size: var(--font-size-sm);">
    {message}
  </p>
  {#snippet actions()}
    <button class="secondary" onclick={oncancel} disabled={loading}>
      {cancelText}
    </button>
    <button class="danger" onclick={onconfirm} disabled={loading}>
      {#if loading}
        <span class="spinner" aria-hidden="true" style="margin-right: var(--space-2);"></span>
        Loading...
      {:else}
        {confirmText}
      {/if}
    </button>
  {/snippet}
</Modal>

<style>
  .spinner {
    display: inline-block;
    width: 12px;
    height: 12px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
