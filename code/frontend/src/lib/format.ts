// Display helpers shared by several components (PR-125).

/** Symbol for a test result: ✓ passed, ✗ failed, △ anything else (not-testable). */
export function resultIcon(r: string): string {
  if (r === 'passed') return '✓'
  if (r === 'failed') return '✗'
  return '△'
}
