/**
 * Guards against dangerous URL schemes in user/agent-supplied links before they
 * are rendered as `<a href>` (F-API-099). A System-Token holder (AI agent) can
 * write `referenceUrl`, so any href originating from stored data must pass this
 * check to prevent stored `javascript:`/`data:` XSS-on-click.
 */
export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const trimmed = url.trim().toLowerCase()
  return !(
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('file:') ||
    trimmed.startsWith('vbscript:')
  )
}
