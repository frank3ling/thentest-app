import { describe, it, expect } from 'vitest'

// REQ-DS-001 (PR-115) and REQ-DS-002 (PR-113), design-system.md: colours and font sizes come from
// the tokens in global.css, so palette and type scale stay changeable in one place.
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

// Style blocks and inline style attributes only — markup like href="#section-panel" is not a colour.
function styles(src: string): string {
  const blocks = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])
  const inline = [...src.matchAll(/style="([^"]*)"/g)].map((m) => m[1])
  const svg = [...src.matchAll(/(?:fill|stroke)="(#[^"]*)"/g)].map((m) => m[1])
  return [...blocks, ...inline, ...svg].join('\n')
}

describe('colours use tokens (REQ-DS-001)', () => {
  it('no component sets a hex, rgb()/hsl() or white/black colour', () => {
    const hits: string[] = []
    for (const [file, src] of Object.entries(sources)) {
      const css = styles(src).replace(/\/\*[\s\S]*?\*\//g, '')
      for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|:\s*(?:white|black)\b/g)) {
        hits.push(`${file}:${m[0]}`)
      }
    }
    expect(hits).toEqual([])
  })
})
