<script lang="ts">
  import type { Attachment } from '../../lib/types'

  interface Props {
    attachments: Attachment[];
    onZoom?: (url: string) => void;
  }

  const { attachments, onZoom }: Props = $props();

  // INV-PROT-007 (PR-133): allowlist, not denylist. The URL parser strips tab/newline like the
  // browser does, so obfuscated schemes ("java\tscript:") are caught; relative URLs are rejected.
  function isSafeUrl(url: string): boolean {
    if (!url) return false
    try {
      const parsed = new URL(url.trim())
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      return false
    }
  }
</script>

<div class="attachments-list-grid">
  {#each attachments as att}
    <div class="attachment-card">
      <div class="attachment-header">
        <span class="file-name">{att.name || 'attachment'}</span>
        <span class="file-size muted">({att.sizeBytes ? `${Math.round(att.sizeBytes / 1024)} KB` : 'size unknown'})</span>
      </div>

      {#if !isSafeUrl(att.url)}
        <div class="unsafe-container">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="warning-icon"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span class="unsafe-text">Blocked (Unsafe URL scheme)</span>
        </div>
      {:else if att.type === 'image'}
        <button
          type="button"
          class="img-zoom-btn"
          onclick={() => { if (onZoom) onZoom(att.url) }}
          aria-label="Enlarge image {att.name || ''}"
        >
          <img src={att.url} alt={att.name || 'Verification Screenshot'} class="thumbnail" />
          <span class="zoom-hint">Click to enlarge</span>
        </button>
      {:else if att.type === 'video'}
        <div class="media-container">
          <video src={att.url} controls preload="metadata" class="video-player">
            <track kind="captions" />
            Your browser does not support HTML5 video player.
          </video>
        </div>
      {:else}
        <div class="download-container">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <a href={att.url} target="_blank" rel="noopener noreferrer" class="download-link">
            View / Download File
          </a>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .attachments-list-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-4);
    width: 100%;
  }

  @media (min-width: 640px) {
    .attachments-list-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  .attachment-card {
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .attachment-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--font-size-xs);
  }

  .file-name {
    font-weight: 600;
    color: var(--color-text);
    word-break: break-all;
  }

  .file-size {
    color: var(--color-text-muted);
    flex-shrink: 0;
  }

  .img-zoom-btn {
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    position: relative;
    border-radius: var(--radius);
    overflow: hidden;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--color-border);
  }

  .thumbnail {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 200ms ease;
  }

  .img-zoom-btn:hover .thumbnail {
    transform: scale(1.02);
  }

  .zoom-hint {
    position: absolute;
    bottom: var(--space-2);
    right: var(--space-2);
    background: color-mix(in srgb, var(--color-black) 60%, transparent);
    color: var(--color-white);
    font-size: var(--font-size-xs);
    padding: 2px 6px;
    border-radius: 3px;
    pointer-events: none;
  }

  .media-container {
    width: 100%;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .video-player {
    width: 100%;
    height: 100%;
    display: block;
    background: var(--color-black);
  }

  .download-container {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px dashed var(--color-border);
    border-radius: var(--radius);
  }

  .download-link {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-primary-text);
  }

  .download-link:hover {
    text-decoration: underline;
  }

  .unsafe-container {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3);
    background: color-mix(in srgb, var(--color-error) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-error) 25%, transparent);
    border-radius: var(--radius);
  }

  .warning-icon {
    color: var(--color-error-text);
    flex-shrink: 0;
  }

  .unsafe-text {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-error-text);
  }
</style>
