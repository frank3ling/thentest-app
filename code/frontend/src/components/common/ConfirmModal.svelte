<script lang="ts">
  import Button from './Button.svelte'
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
    <Button variant="secondary" onclick={oncancel} disabled={loading}>{cancelText}</Button>
    <!-- Danger variant from the shared Button (design-system.md § Button, F-FE-093). -->
    <Button variant="danger" onclick={onconfirm} {loading}>{confirmText}</Button>
  {/snippet}
</Modal>
