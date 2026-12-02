/** Instants as the store keeps them and as model-facing text and exported Markdown show them. */
import type { Instant } from './types.ts'

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/u

/**
 * Read a time written by a model or carried in an import request.
 * @param value - ISO 8601 with an offset or `Z`, optionally followed by a bracketed zone name, which is ignored.
 * @returns the instant, or `undefined` when the text is anything else.
 */
export function parseInstant(value: string): Instant | undefined {
  const stamp = value.trim().replace(/\[[^\]]*\]$/u, '')
  const time = ISO_WITH_OFFSET.test(stamp) ? Date.parse(stamp) : Number.NaN
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}

/**
 * Say which form a refused time must take.
 * @param name - what the time is called in the refusal.
 * @returns the sentence.
 */
export function timeFormatProblem(name: string): string {
  return `${name} must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00.`
}

/**
 * Read the clock.
 * @returns the current instant.
 */
export function nowInstant(): Instant {
  return new Date().toISOString()
}

/**
 * Write an instant as `Nov 28, 9:14 PM PST`; the year follows the day when it is not the current one in that zone.
 * @param instant - the instant to show.
 * @param timeZone - IANA zone the time is shown in.
 * @param now - the instant whose year counts as current.
 * @returns the formatted time.
 */
export function formatInstant(instant: Instant, timeZone: string, now: Instant = nowInstant()): string {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  })
  const parts = (value: Instant): Record<string, string> =>
    Object.fromEntries(format.formatToParts(new Date(value)).map(part => [part.type, part.value]))
  const shown = parts(instant)
  const day = shown.year === parts(now).year ? `${shown.month} ${shown.day}` : `${shown.month} ${shown.day}, ${shown.year}`
  return `${day}, ${shown.hour}:${shown.minute} ${shown.dayPeriod} ${shown.timeZoneName}`
}
