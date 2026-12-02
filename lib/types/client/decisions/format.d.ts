/** What the Decisions view derives from a stored decision: order, state lines and times. */
import type { DecisionAnswer, DecisionRecord, Instant, ItemRecord } from '../../host/types.ts';
/** Where and when a time is shown; absent fields follow the browser. */
export interface TimeFormat {
    readonly locale?: string;
    readonly timeZone?: string;
    readonly now?: Date;
}
/**
 * Format an instant as the old files wrote times.
 * @param instant - ISO 8601 instant.
 * @param format - locale, time zone and current time; the browser's by default.
 * @returns for example `Nov 28, 9:14 PM PST`, with the year when it is not the current one.
 */
export declare function formatTime(instant: Instant, format?: TimeFormat): string;
/**
 * Format the time a quoted comment carries.
 * @param date - the comment's date as stored: an ISO 8601 instant, or words the thread wrote.
 * @param format - locale, time zone and current time; the browser's by default.
 * @returns an instant as {@link formatTime} writes it; anything else unchanged.
 */
export declare function formatCommentDate(date: string, format?: TimeFormat): string;
/**
 * Pick the decisions the view lists.
 * @param items - every item body of the thread.
 * @returns open decisions and answered ones the thread has not finished acting on, most urgent first, then by number.
 */
export declare function listedDecisions(items: readonly ItemRecord[]): DecisionRecord[];
/**
 * Find the answer in force.
 * @param item - the decision.
 * @returns the latest answer the user has not cancelled, if any.
 */
export declare function standingAnswer(item: DecisionRecord): DecisionAnswer | undefined;
/**
 * Tell whether a decision stays where the visit showed it although it is no longer open.
 * @param item - the decision, or its catalog row.
 * @param seen - ids of the decisions already shown during the visit.
 * @returns whether it was shown and has since been answered; its place then holds the marker. A dropped item leaves.
 */
export declare function keepsItsPlace(item: {
    readonly id: string;
    readonly state: string;
}, seen: ReadonlySet<string>): boolean;
/**
 * Pick the decisions a visit to the view shows.
 * @param items - every item body of the thread.
 * @param seen - ids of the decisions already shown during the visit.
 * @returns the listed decisions, and those shown earlier that were since answered to the end, in the same order.
 */
export declare function shownDecisions(items: readonly ItemRecord[], seen: ReadonlySet<string>): DecisionRecord[];
//# sourceMappingURL=format.d.ts.map