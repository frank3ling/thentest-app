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

