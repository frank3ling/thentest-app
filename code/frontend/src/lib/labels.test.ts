import { describe, it, expect } from 'vitest'
import { describeHidden, visibleLabels, withLabelValue } from './labels'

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

// PR-125: a label clicked in a row becomes the filter value, even if the value list
// (facets in InvariantList, current page in ProtocolList) does not contain it yet.
describe('withLabelValue', () => {
  it('keeps a list that already contains the value', () => {
    const values = ['a', 'b']
    expect(withLabelValue(values, 'b')).toBe(values)
  })

  it('adds a missing value and sorts', () => {
    expect(withLabelValue(['c', 'a'], 'b')).toEqual(['a', 'b', 'c'])
  })

  it('does not change the list it was given', () => {
    const values = ['b']
    withLabelValue(values, 'a')
    expect(values).toEqual(['b'])
  })
})
