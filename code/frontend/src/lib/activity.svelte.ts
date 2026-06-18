/**
 * Client-side activity tracking for notification dots and NEW markers.
 * Uses localStorage to persist per-tab lastSeenAt timestamps.
 */

const STORAGE_KEY_PREFIX = 'thentest:lastSeen:'

export function getLastSeenAt(tab: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE_KEY_PREFIX}${tab}`)
  } catch {
    return null
  }
}

export function markSeen(tab: string): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${tab}`, new Date().toISOString())
  } catch {
    // graceful degradation
  }
}

/**
 * Check if a tab has unseen items (for notification dot).
 * Returns true if there are items newer than lastSeenAt.
 */
export function hasUnseen(tab: string, items: Array<{ createdAt: string }>): boolean {
  const lastSeen = getLastSeenAt(tab)
  if (!lastSeen) return false
  return items.some(item => item.createdAt > lastSeen)
}
