import { describe, it, expect } from 'vitest'

// REQ-DS-002 (design-system.md, PR-113): font sizes come from the --font-size-* tokens, so the
// scale stays changeable in one place and no text drops below --font-size-xs (12px).
const sources = import.meta.glob('./**/*.svelte', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

// Display numeral of the 404 page — decorative, not running text.
const ALLOWED = new Set(['./components/NotFound.svelte:font-size: 4rem'])

describe('font sizes use tokens (REQ-DS-002)', () => {
  it('scans the components', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })

  it('no component sets a fixed px/rem font size', () => {
    const hits: string[] = []
    for (const [file, src] of Object.entries(sources)) {
      for (const m of src.matchAll(/font-size:\s*[0-9.]+(?:px|rem)/g)) {
        const hit = `${file}:${m[0].replace(/\s+/g, ' ')}`
        if (!ALLOWED.has(hit)) hits.push(hit)
      }
    }
    expect(hits).toEqual([])
  })
})
