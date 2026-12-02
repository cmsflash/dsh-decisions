/** Which stored URLs may become a link. */

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

/**
 * Check a stored URL before it becomes an `href`.
 * @param url - a URL the model or an import supplied.
 * @returns the URL when its scheme is `http`, `https` or `mailto`; otherwise undefined, and the caller shows it as text.
 */
export function linkableUrl(url: string): string | undefined {
  try {
    return LINK_PROTOCOLS.has(new URL(url).protocol) ? url : undefined
  } catch {
    // Not an absolute URL: a relative `href` would resolve against the app's own origin.
    return undefined
  }
}
