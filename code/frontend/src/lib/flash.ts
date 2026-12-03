// One-shot success message carried across a navigation (design-system.md § Aktions-Feedback):
// the editor leaves "Changes saved", the detail page takes it once and shows it inline.
let pending: string | null = null

export function setFlash(message: string): void {
  pending = message
}

export function takeFlash(): string | null {
  const message = pending
  pending = null
  return message
}
