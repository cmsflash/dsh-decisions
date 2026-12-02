/** The browser's time zone, sent with what the user writes so the thread reads times as the user does. */

/**
 * Read the browser's time zone.
 * @returns its IANA name, for example `America/Los_Angeles`.
 */
export function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone
}
