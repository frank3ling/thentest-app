<script lang="ts">
  interface Option {
    value: string | number
    label: string
  }

  interface Props {
    id?: string
    value: string | number
    options: Option[]
    ariaLabel: string
    placeholder?: string
    emptyValue?: string | number
    onchange?: () => void
    [key: string]: any
  }

  let {
    id,
    value = $bindable(''),
    options,
    ariaLabel,
    placeholder = 'Select option',
    emptyValue = '',
    onchange,
    ...rest
  }: Props = $props()
</script>

<span class="filter-select" class:active={value !== emptyValue}>
  <select
    id={id}
    bind:value={value}
    class:active={value !== emptyValue}
    aria-label={ariaLabel}
    onchange={onchange}
    {...rest}
  >
    <option value={emptyValue}>{placeholder}</option>
    {#each options as opt}
      <option value={opt.value}>{opt.label}</option>
    {/each}
  </select>
  <svg class="chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
</span>

<style>
  .filter-select {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    color: var(--color-text-muted);
  }

  .filter-select:hover,
  .filter-select.active {
    color: var(--color-primary-text);
  }

  .filter-select:not(.active):hover {
    color: var(--color-text);
  }

  select {
    /* Compact control height (~30px, like the small Reset button) — still above the 24px
       minimum target size of WCAG 2.5.8. Native arrow replaced by .chevron so it keeps a
       visible distance from the right border. */
    appearance: none;
    padding: 6px 30px 6px 10px;
    border: 1px solid var(--color-border-control);
    border-radius: var(--radius);
    background: var(--color-surface-raised);
    color: inherit;
    font-size: var(--font-size-sm);
    line-height: 1.3;
    cursor: pointer;
    transition: all 120ms cubic-bezier(0.4, 0, 0.2, 1);
    width: auto;
    outline: none;
  }

  /* Hover lighter than rest (REQ-A11Y-020); focus/active stay primary (design-system.md, PR-132). */
  select:hover {
    border-color: var(--color-text-muted);
  }

  select:focus {
    outline: 2px solid var(--color-primary-200);
    outline-offset: -1px;
    border-color: var(--color-primary);
  }

  select.active {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 5%, transparent);
    font-weight: 500;
  }

  .chevron {
    position: absolute;
    right: 10px;
    pointer-events: none;
  }
</style>
