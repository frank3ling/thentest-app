<script lang="ts">
  import { api } from '../lib/api'
  import { navigate } from '../lib/router.svelte'
  import { setFlash } from '../lib/flash'
  import type { Invariant, Severity } from '../lib/types'

  interface Props {
    id?: string
  }

  const { id }: Props = $props()
  const isEdit = $derived(!!id)

  let title = $state('')
  let statement = $state('')
  let severity = $state<Severity>('medium')
  let referenceUrl = $state('')
  let precondition = $state('')
  let assertion = $state('')
  let failureIndicator = $state('')
  let verificationHint = $state('')
  let labels = $state<Array<{ key: string; value: string }>>([])

  let loading = $state(false)
  let saving = $state(false)
  let error = $state('')
  let fieldErrors = $state<Record<string, string>>({})

  $effect(() => {
    if (id) {
      loadInvariant(id)
    } else {
      clearForm()
    }
  })

  async function loadInvariant(invId: string) {
    loading = true
    error = ''
    try {
      const inv = await api<Invariant>(`/api/v1/invariants/${invId}`)
      if (inv.status === 'archived') {
        navigate(`/inv/${invId}`)
        return
      }
      title = inv.title
      statement = inv.statement
      severity = inv.severity
      referenceUrl = inv.referenceUrl
      precondition = inv.precondition || ''
      assertion = inv.assertion
      failureIndicator = inv.failureIndicator
      verificationHint = inv.verificationHint || ''
      labels = inv.labels
        ? Object.entries(inv.labels).map(([key, value]) => ({ key, value }))
        : []
    } catch (e: any) {
      error = e.message || 'Failed to load invariant'
    } finally {
      loading = false
    }
  }

  function addLabel() {
    labels = [...labels, { key: '', value: '' }]
  }

  function removeLabel(index: number) {
    labels = labels.filter((_, i) => i !== index)
  }

  async function save() {
    saving = true
    error = ''
    fieldErrors = {}

    const labelsObj: Record<string, string> = {}
    for (const l of labels) {
      if (l.key.trim()) labelsObj[l.key.trim()] = l.value.trim()
    }

    const body: Record<string, unknown> = {
      title,
      statement,
      severity,
      assertion,
      failureIndicator,
      referenceUrl,
    }
    if (isEdit) {
      // An omitted field keeps its stored value, so a cleared field must be sent: "" clears the
      // text, labels replace the stored set as a whole (also with {}).
      body.precondition = precondition
      body.verificationHint = verificationHint
      body.labels = labelsObj
    } else {
      if (precondition) body.precondition = precondition
      if (verificationHint) body.verificationHint = verificationHint
      if (Object.keys(labelsObj).length > 0) body.labels = labelsObj
    }

    try {
      if (isEdit) {
        await api(`/api/v1/invariants/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        setFlash('Changes saved')
        navigate(`/inv/${id}`)
      } else {
        const created = await api<Invariant>('/api/v1/invariants', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        navigate(`/inv/${created.id}`)
      }
    } catch (e: any) {
      error = e.message || 'Save failed'
      if (e.details && Array.isArray(e.details)) {
        const errors: Record<string, string> = {}
        for (const issue of e.details) {
          const path = issue.path?.[0]
          if (path) {
            errors[path] = issue.message
          }
        }
        fieldErrors = errors
      }
    } finally {
      saving = false
    }
  }

  function cancel() {
    if (isEdit && id) {
      navigate(`/inv/${id}`)
    } else {
      navigate('/review')
    }
  }

  function clearForm() {
    title = ''
    statement = ''
    severity = 'medium'
    referenceUrl = ''
    precondition = ''
    assertion = ''
    failureIndicator = ''
    verificationHint = ''
    labels = []
    error = ''
    fieldErrors = {}
  }
</script>

<div class="editor-view">
  {#if loading}
    <p class="empty">Loading…</p>
  {:else}
    <div class="editor-header">
      <div class="title-group">
        <h1>{isEdit ? 'Edit Invariant' : 'Create Invariant'}</h1>
        <p class="subtitle">{isEdit ? 'Modify invariant statement, details, and labels.' : 'Define a new system assertion, severity, and verification instructions.'}</p>
      </div>
      <div class="editor-actions">
        {#if isEdit}
          <button type="button" class="secondary" onclick={cancel} disabled={saving}>Cancel</button>
        {:else}
          <button type="button" class="secondary" onclick={clearForm} disabled={saving}>Clear</button>
        {/if}
        <button type="submit" form="invariant-form" class="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>

    {#if error}
      <div class="editor-error" role="alert">{error}</div>
    {/if}

    <form id="invariant-form" class="editor-form" onsubmit={(e) => { e.preventDefault(); save() }}>
      <div class="field">
        <label for="f-title">Title <span class="required">*</span></label>
        <input
          id="f-title"
          type="text"
          bind:value={title}
          placeholder="Short name, e.g. Lists sorted per tab (max. ~80 characters)"
          required
          aria-invalid={fieldErrors.title ? 'true' : undefined}
          aria-describedby={fieldErrors.title ? 'f-title-err' : undefined}
        />
        {#if fieldErrors.title}
          <span id="f-title-err" class="field-error-msg">{fieldErrors.title}</span>
        {/if}
      </div>

      <div class="field">
        <label for="f-statement">Statement <span class="required">*</span></label>
        <input
          id="f-statement"
          type="text"
          bind:value={statement}
          required
          placeholder="The invariant — one sentence, timeless"
          aria-invalid={fieldErrors.statement ? 'true' : undefined}
          aria-describedby={fieldErrors.statement ? 'f-statement-err' : undefined}
        />
        {#if fieldErrors.statement}
          <span id="f-statement-err" class="field-error-msg">{fieldErrors.statement}</span>
        {/if}
      </div>

      <div class="field-row">
        <div class="field">
          <label for="f-severity">Severity <span class="required">*</span></label>
          <select
            id="f-severity"
            bind:value={severity}
            aria-invalid={fieldErrors.severity ? 'true' : undefined}
            aria-describedby={fieldErrors.severity ? 'f-severity-err' : undefined}
          >
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          {#if fieldErrors.severity}
            <span id="f-severity-err" class="field-error-msg">{fieldErrors.severity}</span>
          {/if}
        </div>

        <div class="field field-grow">
          <label for="f-ref">Reference URL <span class="required">*</span></label>
          <input
            id="f-ref"
            type="url"
            bind:value={referenceUrl}
            required
            placeholder="https://..."
            aria-invalid={fieldErrors.referenceUrl ? 'true' : undefined}
            aria-describedby={fieldErrors.referenceUrl ? 'f-ref-err' : undefined}
          />
          {#if fieldErrors.referenceUrl}
            <span id="f-ref-err" class="field-error-msg">{fieldErrors.referenceUrl}</span>
          {/if}
        </div>
      </div>

      <div class="field">
        <label for="f-assertion">Assertion <span class="required">*</span></label>
        <textarea
          id="f-assertion"
          bind:value={assertion}
          required
          rows="3"
          placeholder="What exactly must hold true?"
          aria-invalid={fieldErrors.assertion ? 'true' : undefined}
          aria-describedby={fieldErrors.assertion ? 'f-assertion-err' : undefined}
        ></textarea>
        {#if fieldErrors.assertion}
          <span id="f-assertion-err" class="field-error-msg">{fieldErrors.assertion}</span>
        {/if}
      </div>

      <div class="field">
        <label for="f-failure">Failure Indicator <span class="required">*</span></label>
        <textarea
          id="f-failure"
          bind:value={failureIndicator}
          required
          rows="3"
          placeholder="What symptoms indicate a violation?"
          aria-invalid={fieldErrors.failureIndicator ? 'true' : undefined}
          aria-describedby={fieldErrors.failureIndicator ? 'f-failure-err' : undefined}
        ></textarea>
        {#if fieldErrors.failureIndicator}
          <span id="f-failure-err" class="field-error-msg">{fieldErrors.failureIndicator}</span>
        {/if}
      </div>

      <div class="field">
        <label for="f-precondition">Precondition</label>
        <textarea
          id="f-precondition"
          bind:value={precondition}
          rows="2"
          placeholder="System state required for testing (optional)"
          aria-invalid={fieldErrors.precondition ? 'true' : undefined}
          aria-describedby={fieldErrors.precondition ? 'f-precondition-err' : undefined}
        ></textarea>
        {#if fieldErrors.precondition}
          <span id="f-precondition-err" class="field-error-msg">{fieldErrors.precondition}</span>
        {/if}
      </div>

      <div class="field">
        <label for="f-hint">Verification Hint</label>
        <textarea
          id="f-hint"
          bind:value={verificationHint}
          rows="2"
          placeholder="How to verify — a starting point, not a fixed path (optional)"
          aria-invalid={fieldErrors.verificationHint ? 'true' : undefined}
          aria-describedby={fieldErrors.verificationHint ? 'f-hint-err' : undefined}
        ></textarea>
        {#if fieldErrors.verificationHint}
          <span id="f-hint-err" class="field-error-msg">{fieldErrors.verificationHint}</span>
        {/if}
      </div>

      <div class="field">
        <span class="field-label">Labels</span>
        <div class="labels-editor">
          {#each labels as label, i}
            <div class="label-row">
              <input type="text" bind:value={label.key} placeholder="key" class="label-key" aria-label="Label Key" />
              <input type="text" bind:value={label.value} placeholder="value" class="label-value" aria-label="Label Value" />
              <button type="button" class="label-remove" onclick={() => removeLabel(i)} aria-label="Remove label">✕</button>
            </div>
          {/each}
          <button type="button" class="btn btn-small" onclick={addLabel}>+ Add label</button>
        </div>
      </div>
    </form>
  {/if}
</div>

<style>
  .editor-view {
    max-width: 720px;
    padding: var(--space-4);
  }

  .editor-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-4);
  }

  .editor-header h1 {
    font-size: var(--font-size-xl);
    font-weight: 600;
    margin: 0;
  }

  .title-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .subtitle {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    margin: 0;
  }

  .editor-actions {
    display: flex;
    gap: var(--space-2);
  }

  .editor-error {
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-error) 20%, transparent);
    color: var(--color-error-text);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    margin-bottom: var(--space-3);
    font-size: var(--font-size-sm);
  }

  .editor-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .field label,
  .field-label {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text-muted);
  }

  .required {
    color: var(--color-error-text);
  }

  .field-row {
    display: flex;
    gap: var(--space-3);
  }

  .field-grow {
    flex: 1;
  }

  textarea {
    resize: vertical;
    line-height: 1.5;
  }

  .labels-editor {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .label-row {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .label-key {
    width: 140px;
  }

  .label-value {
    flex: 1;
  }

  .label-remove {
    background: none;
    border: none;
    color: var(--color-text-muted);
    cursor: pointer;
    padding: var(--space-1);
    font-size: var(--font-size-sm);
    transition: color 150ms ease;
  }

  .label-remove:hover {
    color: var(--color-error-text);
  }

  .btn-small {
    padding: var(--space-1) var(--space-2);
    font-size: var(--font-size-xs);
    background: transparent;
    border: 1px solid var(--color-border);
    color: var(--color-text-muted);
    align-self: flex-start;
    border-radius: var(--radius);
    font-weight: 500;
    transition: all 150ms ease;
  }

  .btn-small:hover {
    color: var(--color-text);
    background: var(--color-surface-raised);
    border-color: var(--color-primary);
  }

  .field-error-msg {
    color: var(--color-error-text);
    font-size: var(--font-size-xs);
    margin-top: 2px;
  }
</style>