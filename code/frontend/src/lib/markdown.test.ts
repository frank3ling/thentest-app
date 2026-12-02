import { expect, test, vi } from 'vitest'
import { marked } from 'marked'
import { renderMarkdown } from './markdown'

test('markdown rendering utility', () => {
  // Test empty state
  expect(renderMarkdown(null)).toBe('—')
  expect(renderMarkdown(undefined)).toBe('—')
  expect(renderMarkdown('')).toBe('—')

  // Test basic markdown parsing
  const md = 'This is **bold** and *italic* and `code`.'
  const html = renderMarkdown(md)
  expect(html).toContain('<strong>bold</strong>')
  expect(html).toContain('<em>italic</em>')
  expect(html).toContain('<code>code</code>')

  // Test HTML rendering safety (XSS prevention)
  const malicious = 'Normal text <script>alert("XSS")</script> and <img src="x" onerror="alert(1)">'
  const sanitized = renderMarkdown(malicious)
  
  // Script tags should be stripped
  expect(sanitized).not.toContain('<script>')
  expect(sanitized).not.toContain('alert("XSS")')
  
  // Onerror event attributes must be removed
  expect(sanitized).not.toContain('onerror')
  // Safe image tag can remain (DOMPurify allows it but strips malicious attributes)
  expect(sanitized).toContain('<img src="x">')

  // Test fallback if marked.parse throws an error
  const parseSpy = vi.spyOn(marked, 'parse').mockImplementationOnce(() => {
    throw new Error('Parser error simulation')
  })
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  
  const errorFallback = renderMarkdown('Fallback text')
  expect(errorFallback).toBe('Fallback text')
  expect(consoleErrorSpy).toHaveBeenCalled()
  
  parseSpy.mockRestore()
  consoleErrorSpy.mockRestore()

  // Test fallback if marked.parse returns non-string (e.g. unexpected object/Promise)
  const parseSpyNonString = vi.spyOn(marked, 'parse').mockImplementationOnce(() => {
    return { some: 'promise-or-object' } as any
  })
  const nonStringFallback = renderMarkdown('Fallback text 2')
  expect(nonStringFallback).toBe('Fallback text 2')
  
  parseSpyNonString.mockRestore()
})


// INV-UI-014 (PR-135): markdown from invariant fields and protocol summaries never executes script.
// The rendered HTML is parsed into a DOM and searched, so the check does not depend on how the
// sanitizer formats its output.
test('INV-UI-014: rendered markdown contains no script, embedding element, event handler or javascript: link', () => {
  const payloads = [
    '<script>window.__xss=1</script>',
    '<img src="x" onerror="window.__xss=1">',
    '[click](javascript:window.__xss=1)',
    '<a href="JaVaScRiPt:window.__xss=1">click</a>',
    '<a href="java\tscript:window.__xss=1">tab</a>',
    '<iframe srcdoc="<script>window.__xss=1</script>"></iframe>',
    '<object data="javascript:window.__xss=1"></object>',
    '<embed src="javascript:window.__xss=1">',
    '<svg onload="window.__xss=1"><circle r="1"/></svg>',
    '| a | b |\n|---|---|\n| <span onmouseover="window.__xss=1">x</span> | y |',
    '<details open ontoggle="window.__xss=1"><summary>s</summary></details>',
  ]
  for (const payload of payloads) {
    const host = document.createElement('div')
    host.innerHTML = renderMarkdown(`Text before\n\n${payload}\n\nText after`)
    const found: string[] = []
    if (host.querySelector('script, iframe, object, embed')) found.push('element')
    for (const el of Array.from(host.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        if (/^on/i.test(attr.name)) found.push(`${el.tagName}[${attr.name}]`)
        if (/^\s*javascript:/i.test(attr.value.replace(/[\s\u0000-\u001f]/g, ''))) found.push(`${el.tagName}[${attr.name}=javascript:]`)
      }
    }
    expect({ payload, found }).toEqual({ payload, found: [] })
    expect(host.textContent).toContain('Text before')
  }
})
