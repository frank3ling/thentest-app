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

<style>
  select {
    /* 44px touch target (WCAG 2.5.8) without visually inflating the control. */
    min-height: 44px;
    padding: 10px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface-raised);
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    cursor: pointer;
    transition: all 120ms cubic-bezier(0.4, 0, 0.2, 1);
    width: auto;
    flex: 0 0 auto;
    outline: none;
  }

  select:hover {
    color: var(--color-text);
    border-color: color-mix(in srgb, var(--color-white) 20%, transparent);
  }

  select:focus {
    outline: 2px solid var(--color-primary-200);
    outline-offset: -1px;
    border-color: var(--color-primary);
  }

  select.active {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 5%, transparent);
    color: var(--color-primary-text);
    font-weight: 500;
  }
</style>
