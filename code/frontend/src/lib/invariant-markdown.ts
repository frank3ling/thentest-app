/**
 * Markdown parser/serializer for invariant entities.
 * Converts between structured fields and the markdown editor format.
 */

export interface InvariantFields {
  title: string
  statement: string
  severity: string
  referenceUrl: string
  precondition: string
  assertion: string
  failureIndicator: string
  verificationHint: string
  labels: Record<string, string>
}

export interface ParseResult {
  fields: InvariantFields
  unknownSections: string[]
}

/** Known section headings (order = template order) */
const KNOWN_SECTIONS = [
  'Title',
  'Statement',
  'Severity',
  'Reference URL',
  'Precondition',
  'Assertion',
  'Failure Indicator',
  'Verification Hint',
  'Labels',
] as const

type SectionName = (typeof KNOWN_SECTIONS)[number]

/** Matches any markdown heading (1-6 #) */
const HEADING_REGEX = /^#{1,6}\s+(.+)$/

/** Lookup: lowercase section name → canonical name */
const KNOWN_SECTIONS_LOWER = new Map<string, SectionName>(
  KNOWN_SECTIONS.map(s => [s.toLowerCase(), s])
)

/**
 * Parse markdown into structured invariant fields.
 * Matches sections by their text content (case-insensitive),
 * regardless of heading level (# to ######).
 */
export function parseInvariantMarkdown(markdown: string): ParseResult {
  const lines = markdown.split('\n')
  const sections: Map<string, string[]> = new Map()
  const unknownSections: string[] = []
  let currentSection: string | null = null

  for (const line of lines) {
    const match = line.match(HEADING_REGEX)
    if (match) {
      const heading = match[1].trim()
      const canonical = KNOWN_SECTIONS_LOWER.get(heading.toLowerCase())
      if (canonical) {
        currentSection = canonical
      } else {
        currentSection = heading
        unknownSections.push(heading)
      }
      if (!sections.has(currentSection)) {
        sections.set(currentSection, [])
      }
    } else if (currentSection) {
      sections.get(currentSection)!.push(line)
    }
  }

  function getContent(name: SectionName): string {
    const lines = sections.get(name)
    if (!lines) return ''
    return lines.join('\n').trim()
  }

  function parseLabels(content: string): Record<string, string> {
    const labels: Record<string, string> = {}
    if (!content) return labels
    for (const line of content.split('\n')) {
      const match = line.match(/^\s*[-*]?\s*`?(\S+?)`?\s*:\s*(.+)$/)
      if (match) {
        labels[match[1].trim()] = match[2].trim()
      }
    }
    return labels
  }

  return {
    fields: {
      title: getContent('Title'),
      statement: getContent('Statement'),
      severity: getContent('Severity').toLowerCase().trim(),
      referenceUrl: getContent('Reference URL').trim(),
      precondition: getContent('Precondition'),
      assertion: getContent('Assertion'),
      failureIndicator: getContent('Failure Indicator'),
      verificationHint: getContent('Verification Hint'),
      labels: parseLabels(getContent('Labels')),
    },
    unknownSections,
  }
}

/**
 * Serialize invariant fields to markdown template.
 */
export function serializeInvariantMarkdown(fields: Partial<InvariantFields>): string {
  const lines: string[] = []

  lines.push('## Title', '', fields.title || '', '')
  lines.push('## Statement', '', fields.statement || '', '')
  lines.push('## Severity', '', fields.severity || 'medium', '')
  lines.push('## Reference URL', '', fields.referenceUrl || '', '')
  lines.push('## Precondition', '', fields.precondition || '', '')
  lines.push('## Assertion', '', fields.assertion || '', '')
  lines.push('## Failure Indicator', '', fields.failureIndicator || '', '')
  lines.push('## Verification Hint', '', fields.verificationHint || '', '')

  lines.push('## Labels', '')
  if (fields.labels && Object.keys(fields.labels).length > 0) {
    for (const [key, value] of Object.entries(fields.labels)) {
      lines.push(`- ${key}: ${value}`)
    }
  }
  lines.push('')

  return lines.join('\n')
}

/**
 * Generate an empty template for creating a new invariant.
 */
export function emptyTemplate(): string {
  return serializeInvariantMarkdown({})
}

/**
 * Validate parsed fields, return list of errors.
 */
export function validateFields(fields: InvariantFields): string[] {
  const errors: string[] = []
  if (!fields.title) errors.push('Title is required')
  if (!fields.statement) errors.push('Statement is required')
  if (!['critical', 'high', 'medium', 'low'].includes(fields.severity)) {
    errors.push('Severity must be one of: critical, high, medium, low')
  }
  if (!fields.assertion) errors.push('Assertion is required')
  if (!fields.failureIndicator) errors.push('Failure Indicator is required')
  if (!fields.referenceUrl) {
    errors.push('Reference URL is required')
  } else {
    try {
      new URL(fields.referenceUrl)
    } catch {
      errors.push('Reference URL must be a valid URL')
    }
  }
  return errors
}
