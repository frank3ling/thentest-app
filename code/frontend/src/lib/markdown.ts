import { marked } from 'marked'
import DOMPurify from 'dompurify'

export function renderMarkdown(text: string | null | undefined): string {
  if (!text) return '—'
  try {
    const parsed = marked.parse(text)
    if (typeof parsed === 'string') {
      return DOMPurify.sanitize(parsed)
    }
    return DOMPurify.sanitize(text)
  } catch (e) {
    console.error('Failed to parse markdown', e)
    return DOMPurify.sanitize(text)
  }
}
