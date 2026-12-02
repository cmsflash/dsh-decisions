/** Instants as the store keeps them and as model-facing text and exported Markdown show them. */
import type { Instant } from './types.ts';
/**
 * Read a time written by a model or carried in an import request.
 * @param value - ISO 8601 with an offset or `Z`, optionally followed by a bracketed zone name, which is ignored.
 * @returns the instant, or `undefined` when the text is anything else.
 */
export declare function parseInstant(value: string): Instant | undefined;
/**
 * Say which form a refused time must take.
 * @param name - what the time is called in the refusal.
 * @returns the sentence.
 */
export declare function timeFormatProblem(name: string): string;
/**
 * Read the clock.
 * @returns the current instant.
 */
export declare function nowInstant(): Instant;
/**
 * Write an instant as `Nov 28, 9:14 PM PST`; the year follows the day when it is not the current one in that zone.
 * @param instant - the instant to show.
 * @param timeZone - IANA zone the time is shown in.
 * @param now - the instant whose year counts as current.
 * @returns the formatted time.
 */
export declare function formatInstant(instant: Instant, timeZone: string, now?: Instant): string;
//# sourceMappingURL=time.d.ts.map