<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'

  interface Props {
    id: string
    value: string
    required?: boolean
    minlength?: number
    autocomplete?: HTMLInputAttributes['autocomplete']
    disabled?: boolean
    /** Ids of hint and error texts for this field (REQ-A11Y-012). */
    describedby?: string
    invalid?: boolean
  }

  let {
    id,
    value = $bindable(),
    required = false,
    minlength,
    autocomplete,
    disabled = false,
    describedby,
    invalid = false,
  }: Props = $props()
  let showPassword = $state(false)
</script>

<div class="password-wrap">
  <input
    {id}
    type={showPassword ? 'text' : 'password'}
    bind:value
    {required}
    {minlength}
    {autocomplete}
    {disabled}
    aria-describedby={describedby || undefined}
    aria-invalid={invalid ? 'true' : undefined}
  />
  <button
    type="button"
    class="toggle-visibility"
    onclick={() => showPassword = !showPassword}
    aria-label={showPassword ? 'Hide password' : 'Show password'}
    {disabled}
  >
    {#if showPassword}
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
    {:else}
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
    {/if}
  </button>
</div>

<style>
  .password-wrap {
    position: relative;
    display: flex;
  }

  .password-wrap input {
    flex: 1;
    padding-right: 40px;
  }

  .toggle-visibility {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    color: var(--color-text-muted);
    cursor: pointer;
    padding: 0;
    border-radius: 0 var(--radius) var(--radius) 0;
  }

  .toggle-visibility:hover {
    color: var(--color-text);
  }

  .toggle-visibility:focus-visible {
    outline: 2px solid var(--color-primary-200);
    outline-offset: -2px;
  }

  .toggle-visibility:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
