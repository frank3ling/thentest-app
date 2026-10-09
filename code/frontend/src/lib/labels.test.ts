import { describe, it, expect } from 'vitest'
import { describeHidden, visibleLabels } from './labels'

const seven = { agent: 'a', env: 'e', image: 'i', release: 'r', run: 'x', selftest: 'true', session: 's' }

describe('visibleLabels (REQ-UI-072)', () => {
  it('shows all labels when there are at most three', () => {
    expect(visibleLabels({ a: '1', b: '2', c: '3' })).toEqual({
      shown: [['a', '1'], ['b', '2'], ['c', '3']],
      hidden: [],
    })
    expect(visibleLabels(undefined)).toEqual({ shown: [], hidden: [] })
  })

  it('shows the first three in stored order and hides the rest', () => {
    const { shown, hidden } = visibleLabels(seven)
    expect(shown.map(([k]) => k)).toEqual(['agent', 'env', 'image'])
    expect(hidden.map(([k]) => k)).toEqual(['release', 'run', 'selftest', 'session'])
  })

  it('keeps the actively filtered label visible', () => {
    const { shown, hidden } = visibleLabels(seven, 'selftest', 'true')
    expect(shown.map(([k]) => k)).toEqual(['agent', 'env', 'selftest'])
    expect(hidden.map(([k]) => k)).toEqual(['image', 'release', 'run', 'session'])
  })

  it('leaves the order alone when the filtered label is already visible', () => {
    expect(visibleLabels(seven, 'env', 'e').shown.map(([k]) => k)).toEqual(['agent', 'env', 'image'])
  })

  it('matches a key-only filter', () => {
    expect(visibleLabels(seven, 'run').shown.map(([k]) => k)).toEqual(['agent', 'env', 'run'])
  })

  it('describes hidden labels for the tooltip', () => {
    expect(describeHidden([['run', 'x'], ['flag', '']])).toBe('run:x, flag')
  })
})
