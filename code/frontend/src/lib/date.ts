/**
 * Date and time formatting for the UI (cross-cutting/i18n.md): the app is English-only and
 * shows absolute dates in ISO 8601 (`YYYY-MM-DD`, `YYYY-MM-DD HH:mm`) in the viewer's local time,
 * independent of the browser locale. Relative times are always English.
 */

const pad = (n: number) => String(n).padStart(2, '0')

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null : d
}

export function formatDate(iso: string | null | undefined): string {
  const d = parse(iso)
  if (!d) return '—'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDateTime(iso: string | null | undefined): string {
  const d = parse(iso)
  if (!d) return '—'
  return `${formatDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function formatRelativeTime(iso: string | null | undefined): string {
  const date = parse(iso)
  if (!date) return 'never'
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000)
  const diffMins = Math.round(diffSeconds / 60)
  const diffHours = Math.round(diffMins / 60)
  const diffDays = Math.round(diffHours / 24)

  if (Math.abs(diffSeconds) < 60) return rtf.format(diffSeconds, 'second')
  if (Math.abs(diffMins) < 60) return rtf.format(diffMins, 'minute')
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour')
  return rtf.format(diffDays, 'day')
}
