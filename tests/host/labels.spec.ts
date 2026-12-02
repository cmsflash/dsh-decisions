/** Labels are written one way and read in either case. */
import { expect, it } from 'vitest'
import { formatLabel, parseLabel } from '../../src/host/labels.ts'

it('writes an item label and a follow-up label', () => {
  expect(formatLabel('D', 12)).toBe('D12')
  expect(formatLabel('Q', 3, 0)).toBe('Q3')
  expect(formatLabel('D', 12, 2)).toBe('D12.2')
  expect(formatLabel('Q', 3, 1)).toBe('Q3.1')
})

it('reads one letter, a number and an optional follow-up index, in either case', () => {
  expect(parseLabel('D12')).toEqual({ letter: 'D', number: 12 })
  expect(parseLabel(' q3.1 ')).toEqual({ letter: 'Q', number: 3, entryIndex: 1 })
  expect(parseLabel('S14')).toEqual({ letter: 'S', number: 14 })
})

it('reads nothing from text that is not a label', () => {
  for (const text of ['', 'D', '12', 'DD12', 'D0', 'D12.0', 'D12.', 'D1.2.3', 'D-1', 'D 12']) expect(parseLabel(text)).toBeUndefined()
})
