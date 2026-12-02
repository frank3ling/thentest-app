import { describe, it, expect } from 'vitest'
const files = import.meta.glob(['./global.css', './components/Sidebar.svelte'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const globalCss = files['./global.css']
const sidebar = files['./components/Sidebar.svelte']

// INV-A11Y-003 (F-FE-082): text pairs found below 4.5:1 in the self-test of 2026-12-01.

const tokens = Object.fromEntries(
  [...globalCss.matchAll(/(--color-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
)

function resolve(value: string): string {
  const v = value.trim().match(/^var\((--color-[\w-]+)\)$/)
  const hex = v ? tokens[v[1]] : value.trim()
  if (!/^#[0-9a-fA-F]{6}$/.test(hex ?? '')) throw new Error(`Unresolvable colour: ${value}`)
  return hex
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(resolve(a)), luminance(resolve(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function rule(css: string, selector: string): Record<string, string> {
  // Plain string search instead of a RegExp built from `selector` (Semgrep detect-non-literal-regexp).
  let body: string | undefined
  for (let i = css.indexOf(selector); i !== -1 && body === undefined; i = css.indexOf(selector, i + 1)) {
    const rest = css.slice(i + selector.length)
    const open = rest.length - rest.trimStart().length
    if (rest[open] !== '{') continue
    const close = rest.indexOf('}', open)
    if (close !== -1) body = rest.slice(open + 1, close)
  }
  if (!body) throw new Error(`No rule for ${selector}`)
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.split(':').map((s) => s.trim()))
      .filter((d) => d.length === 2 && d[0])
  )
}

describe('text contrast ≥ 4.5:1 (INV-A11Y-003)', () => {
  it('active sidebar action button', () => {
    const r = rule(sidebar, '.sidebar .nav-action.active')
    expect(contrast(r.color, r.background)).toBeGreaterThanOrEqual(4.5)
  })

  // PR-130: the settings group titles sit on the sidebar surface.
  it('settings group title in the sidebar', () => {
    const r = rule(sidebar, '.nav-group-title')
    expect(contrast(r.color, rule(sidebar, '.sidebar').background)).toBeGreaterThanOrEqual(4.5)
  })

  it('placeholder text on input surface', () => {
    const r = rule(globalCss, '::placeholder')
    expect(contrast(r.color, 'var(--color-surface)')).toBeGreaterThanOrEqual(4.5)
  })
})
