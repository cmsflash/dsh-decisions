/** Times in model-facing text name the zone and leave out the current year. */
import { expect, it } from 'vitest'
import { formatInstant, nowInstant } from '../../src/host/time.ts'

const NOW = '2026-11-29T09:02:54.000Z'

it('writes month, day, time and zone abbreviation for an instant of the current year', () => {
  expect(formatInstant('2026-11-29T05:14:00.000Z', 'America/Los_Angeles', NOW)).toBe('Nov 28, 9:14 PM PST')
  expect(formatInstant('2026-07-04T19:05:00.000Z', 'America/Los_Angeles', NOW)).toBe('Jul 4, 12:05 PM PDT')
  expect(formatInstant('2026-11-29T05:14:00.000Z', 'UTC', NOW)).toBe('Nov 29, 5:14 AM UTC')
})

it('adds the year when it is not the current one in that zone', () => {
  expect(formatInstant('2025-11-29T05:14:00.000Z', 'America/Los_Angeles', NOW)).toBe('Nov 28, 2025, 9:14 PM PST')
  expect(formatInstant('2026-01-01T02:00:00.000Z', 'America/Los_Angeles', '2026-01-01T09:00:00.000Z')).toBe('Dec 31, 2025, 6:00 PM PST')
})

it('reads the clock as an ISO instant with milliseconds and compares against it by default', () => {
  const now = nowInstant()
  expect(now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u)
  expect(formatInstant(now, 'UTC')).not.toContain(`, ${now.slice(0, 4)},`)
})
