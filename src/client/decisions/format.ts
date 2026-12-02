/** What the Decisions view derives from a stored decision: order, state lines and times. */
import type { DecisionAnswer, DecisionRecord, Instant, ItemRecord } from '../../host/types.ts'
import { urgencyRank } from '../data/catalog.ts'

/** Where and when a time is shown; absent fields follow the browser. */
export interface TimeFormat {
  readonly locale?: string
  readonly timeZone?: string
  readonly now?: Date
}

/**
 * Format an instant as the old files wrote times.
 * @param instant - ISO 8601 instant.
 * @param format - locale, time zone and current time; the browser's by default.
 * @returns for example `Nov 28, 9:14 PM PST`, with the year when it is not the current one.
 */
export function formatTime(instant: Instant, format: TimeFormat = {}): string {
  const date = new Date(instant)
  const zone = format.timeZone === undefined ? {} : { timeZone: format.timeZone }
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', ...zone })
  const sameYear = year.format(date) === year.format(format.now ?? new Date())
  return new Intl.DateTimeFormat(format.locale, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', ...zone,
    ...(sameYear ? {} : { year: 'numeric' as const }),
  }).format(date)
}

/**
 * Format the time a quoted comment carries.
 * @param date - the comment's date as stored: an ISO 8601 instant, or words the thread wrote.
 * @param format - locale, time zone and current time; the browser's by default.
 * @returns an instant as {@link formatTime} writes it; anything else unchanged.
 */
export function formatCommentDate(date: string, format: TimeFormat = {}): string {
  return /^\d{4}-\d{2}-\d{2}T/u.test(date) && !Number.isNaN(Date.parse(date)) ? formatTime(date, format) : date
}

/**
 * Pick the decisions the view lists.
 * @param items - every item body of the thread.
 * @returns open decisions and answered ones the thread has not finished acting on, most urgent first, then by number.
 */
export function listedDecisions(items: readonly ItemRecord[]): DecisionRecord[] {
  return items
    .filter((item): item is DecisionRecord => item.kind === 'decision'
      && (item.state === 'open' || (item.state === 'answered' && item.consequence?.status !== 'done')))
    .sort((a, b) => urgencyRank(a.urgency?.tier) - urgencyRank(b.urgency?.tier) || a.number - b.number)
}

/**
 * Find the answer in force.
 * @param item - the decision.
 * @returns the latest answer the user has not cancelled, if any.
 */
export function standingAnswer(item: DecisionRecord): DecisionAnswer | undefined {
  return item.answers.findLast(answer => answer.cancel === undefined || answer.cancel.kind === 'too_late')
}

/**
 * Tell whether a decision stays where the visit showed it although it is no longer open.
 * @param item - the decision, or its catalog row.
 * @param seen - ids of the decisions already shown during the visit.
 * @returns whether it was shown and has since been answered; its place then holds the marker. A dropped item leaves.
 */
export function keepsItsPlace(item: { readonly id: string; readonly state: string }, seen: ReadonlySet<string>): boolean {
  return seen.has(item.id) && item.state === 'answered'
}

/**
 * Pick the decisions a visit to the view shows.
 * @param items - every item body of the thread.
 * @param seen - ids of the decisions already shown during the visit.
 * @returns the listed decisions, and those shown earlier that were since answered to the end, in the same order.
 */
export function shownDecisions(items: readonly ItemRecord[], seen: ReadonlySet<string>): DecisionRecord[] {
  const listed = new Set(listedDecisions(items).map(item => item.id))
  return items
    .filter((item): item is DecisionRecord => item.kind === 'decision' && (listed.has(item.id) || keepsItsPlace(item, seen)))
    .sort((a, b) => urgencyRank(a.urgency?.tier) - urgencyRank(b.urgency?.tier) || a.number - b.number)
}
