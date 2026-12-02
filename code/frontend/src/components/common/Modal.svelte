<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    isOpen: boolean
    title: string
    onclose: () => void
    children?: Snippet
    actions?: Snippet
    /** Where focus goes on close; needed when the opener disappears before the dialog opens (F-FE-083). */
    returnFocusTo?: HTMLElement | null
  }

  const {
    isOpen,
    title,
    onclose,
    children,
    actions,
    returnFocusTo = null
  }: Props = $props()

  let modalEl = $state<HTMLElement | null>(null)
  let previouslyFocusedEl: HTMLElement | null = null
  let openedAtPath = ''

  // Unique per instance so two simultaneously mounted dialogs don't collide on
  // the aria-labelledby target (F-FE-050).
  const titleId = `modal-title-${crypto.randomUUID()}`

  // The dialog lives on <body> and the app behind it is inert while open (REQ-A11Y-009, F-FE-083).
  // Initial focus is set here, after the move: moving a node out of #app drops the focus of any
  // element inside it, so focusing before the move left the dialog without focus (F-FE-085).
  function backdropAction(node: HTMLElement) {
    const app = document.getElementById('app')
    previouslyFocusedEl = document.activeElement as HTMLElement
    openedAtPath = window.location.pathname
    document.body.appendChild(node)
    app?.setAttribute('inert', '')
    const card = node.querySelector<HTMLElement>('.modal-card')
    if (card) focusInitial(card)
    return {
      destroy() {
        app?.removeAttribute('inert')
        node.remove()
        // After a route change the page change wins: App.svelte focuses <main> (REQ-A11Y-018, PR-132).
        if (window.location.pathname !== openedAtPath) return
        const target = returnFocusTo ?? previouslyFocusedEl
        if (target?.isConnected) target.focus()
      }
    }
  }

  function modalAction(node: HTMLElement) {
    modalEl = node
    return {
      destroy() {
        modalEl = null
      }
    }
  }

  // Prioritize the first element in the modal body (e.g. form fields), falling back to the close
  // button or the card itself.
  function focusInitial(card: HTMLElement) {
    const body = card.querySelector('.modal-body') as HTMLElement | null
    const bodyFocusable = body ? getFocusableElements(body) : []
    if (bodyFocusable.length > 0) {
      bodyFocusable[0].focus()
      return
    }
    const focusable = getFocusableElements(card)
    if (focusable.length > 0) {
      focusable[0].focus()
    } else {
      card.focus()
    }
  }

  function getFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(
      container.querySelectorAll<HTMLElement>(
        'a[href], area[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), iframe, object, embed, [tabindex="0"], [contenteditable]'
      )
    )
  }

  function handleKeydown(e: KeyboardEvent) {
    if (!isOpen) return

    if (e.key === 'Escape') {
      onclose()
      return
    }

    if (e.key === 'Tab' && modalEl) {
      const focusable = getFocusableElements(modalEl)
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (e.shiftKey) {
        if (document.activeElement === first) {
          last.focus()
          e.preventDefault()
        }
      } else {
        if (document.activeElement === last) {
          first.focus()
          e.preventDefault()
        }
      }
    }
  }

  $effect(() => {
    if (isOpen) {
      window.addEventListener('keydown', handleKeydown)
      return () => {
        window.removeEventListener('keydown', handleKeydown)
      }
    }
  })
</script>

{#if isOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="modal-backdrop"
    use:backdropAction
    onclick={onclose}
    role="presentation"
  >
    <div
      class="modal-card"
      use:modalAction
      onclick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabindex="-1"
    >
      <div class="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button
          class="close-btn"
          onclick={onclose}
          aria-label="Close dialog"
        >
          &times;
        </button>
      </div>

      <div class="modal-body">
        {#if children}
          {@render children()}
        {/if}
      </div>

      {#if actions}
        <div class="modal-actions">
          {@render actions()}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: color-mix(in srgb, var(--color-black) 65%, transparent);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }

  .modal-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    width: 100%;
    max-width: 500px;
    box-shadow: 0 16px 48px color-mix(in srgb, var(--color-black) 50%, transparent);
    display: flex;
    flex-direction: column;
    max-height: 90vh;
    animation: scaleUp 150ms cubic-bezier(0.4, 0, 0.2, 1);
    outline: none;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-4);
    border-bottom: 1px solid var(--color-border-subtle);
  }

  .modal-header h2 {
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-text);
    margin: 0;
  }

  .close-btn {
    background: transparent;
    border: none;
    padding: 0;
    color: var(--color-text-muted);
    font-size: var(--font-size-2xl);
    line-height: 1;
    cursor: pointer;
    opacity: 0.6;
    transition: opacity 120ms ease;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
  }

  .close-btn:hover {
    opacity: 1;
    color: var(--color-text);
    background: var(--color-surface-raised);
  }

  .modal-body {
    padding: var(--space-4);
    overflow-y: auto;
    font-size: var(--font-size-sm);
    color: var(--color-text);
  }

  .modal-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-top: 1px solid var(--color-border-subtle);
    background: var(--color-surface-raised);
    border-bottom-left-radius: var(--radius);
    border-bottom-right-radius: var(--radius);
  }

  @keyframes scaleUp {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
</style>
