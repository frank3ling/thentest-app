// Display helpers shared by several components (PR-125).

/** Symbol for a test result: ✓ passed, ✗ failed, △ anything else (not-testable). */
export function resultIcon(r: string): string {
  if (r === 'passed') return '✓'
  if (r === 'failed') return '✗'
  return '△'
}

/** One-line excerpt of a Markdown summary: markup stripped, whitespace collapsed, cut at `max`. */
export function summaryPreview(summary: string | null | undefined, max = 90): string {
  if (!summary) return ''
  const clean = summary.replace(/[#*`_>]/g, '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? clean.slice(0, max) + '…' : clean
}

/** Readable name of a test result, e.g. for screen-reader text next to `resultIcon`. */
export function resultLabel(r: string): string {
  if (r === 'passed') return 'Passed'
  if (r === 'failed') return 'Failed'
  return 'Not testable'
}
