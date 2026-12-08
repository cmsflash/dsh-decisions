/** What the Decisions view derives from a stored decision: order, state lines and times. */
import type { DecisionRecord, Instant, ItemRecord } from '../../host/types.ts';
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
 * @returns open decisions and answered ones whose answer can still be retracted, most urgent first, then by number.
 */
export declare function listedDecisions(items: readonly ItemRecord[]): DecisionRecord[];
/**
 * Tell whether a global-page row stays where the visit showed it although it is no longer open.
 * @param item - the decision, or its catalog row.
 * @param seen - ids of the decisions already shown during the visit.
 * @returns whether it was shown and has since been answered; its place then holds the marker until the answer can no
 * longer be retracted. A dropped item leaves.
 */
export declare function keepsItsPlace(item: {
    readonly id: string;
    readonly state: string;
}, seen: ReadonlySet<string>): boolean;
//# sourceMappingURL=format.d.ts.map