import { describe, it, expect } from 'vitest'
const files = import.meta.glob(
  ['./global.css', './components/Sidebar.svelte', './components/common/FilterSelect.svelte', './components/SettingsTokens.svelte'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
) as Record<string, string>
const globalCss = files['./global.css']
const sidebar = files['./components/Sidebar.svelte']
const filterSelect = files['./components/common/FilterSelect.svelte']
const settingsTokens = files['./components/SettingsTokens.svelte']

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

// REQ-A11Y-020 / INV-A11Y-003 (PR-132, F-FE-087): the border of every input field uses
// --color-border-control, which reaches 3:1 on all three surfaces a field can stand on.
const SURFACES = ['var(--color-bg)', 'var(--color-surface)', 'var(--color-surface-raised)']

function borderToken(decl: string | undefined): string {
  const m = decl?.match(/var\((--color-[\w-]+)\)/)
  if (!m) throw new Error(`No colour token in border: ${decl}`)
  return m[1]
}

describe('input field borders ≥ 3:1 (REQ-A11Y-020)', () => {
  it('--color-border-control reaches 3:1 on bg, surface and surface-raised', () => {
    for (const surface of SURFACES) {
      expect(contrast('var(--color-border-control)', surface), surface).toBeGreaterThanOrEqual(3)
    }
  })

  it('global input, textarea and select use --color-border-control', () => {
    expect(borderToken(rule(globalCss, 'select').border)).toBe('--color-border-control')
  })

  it('FilterSelect uses --color-border-control, hover gets lighter (text-muted)', () => {
    // Leading newline + indent: a bare 'select' would also match inside '.filter-select'.
    expect(borderToken(rule(filterSelect, '\n  select').border)).toBe('--color-border-control')
    expect(borderToken(rule(filterSelect, 'select:hover')['border-color'])).toBe('--color-text-muted')
  })

  it('expiry select in the API key form uses --color-border-control', () => {
    expect(borderToken(rule(settingsTokens, '.inline-form .token-expires').border)).toBe('--color-border-control')
  })
})

// INV-A11Y-003: the focus ring reaches 3:1 on every surface (coverage for the invariant's
// focus-ring clause, which the self-test does not measure).
describe('focus ring ≥ 3:1 (INV-A11Y-003)', () => {
  it('--color-primary-200 on bg, surface and surface-raised', () => {
    for (const surface of SURFACES) {
      expect(contrast('var(--color-primary-200)', surface), surface).toBeGreaterThanOrEqual(3)
    }
  })
})
